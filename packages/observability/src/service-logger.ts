import { ConsoleLogger, type LogLevel } from '@nestjs/common'
import { getRequestId } from './request-context.js'

const SENSITIVE_KEY = /authorization|cookie|password|secret|token|signature|private.?key|connection.?string/i
const SENSITIVE_ENVIRONMENT_KEYS = [
  'DATABASE_URL',
  'JWT_ACCESS_PRIVATE',
  'RABBITMQ_URL',
  'REDIS_URL',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET'
]

export class ServiceLogger extends ConsoleLogger {
  constructor(private readonly serviceName: string) {
    const json = readLogFormat() === 'json'
    super({
      colors: !json,
      compact: json,
      json,
      logLevels: readLogLevels(),
      prefix: serviceName
    })
  }

  protected printMessages(
    messages: unknown[],
    context = '',
    logLevel: LogLevel = 'log',
    writeStreamType?: 'stdout' | 'stderr',
    errorStack?: unknown
  ): void {
    super.printMessages(
      messages.map((message) => sanitize(message)),
      sanitizeString(context),
      logLevel,
      writeStreamType,
      sanitize(errorStack)
    )
  }

  protected getJsonLogObject(
    message: unknown,
    options: {
      context: string
      logLevel: LogLevel
      writeStreamType?: 'stdout' | 'stderr'
      errorStack?: unknown
    }
  ) {
    const base = super.getJsonLogObject(message, options)
    const fields = isRecord(message) ? message : {}
    const requestId = getRequestId()

    return {
      message: typeof fields.message === 'string' ? fields.message : message,
      ...fields,
      level: base.level,
      pid: base.pid,
      timestamp: base.timestamp,
      service: this.serviceName,
      environment: process.env.NODE_ENV ?? 'development',
      ...(requestId ? { requestId } : {}),
      ...(base.context ? { context: base.context } : {}),
      ...(base.stack ? { stack: base.stack } : {})
    }
  }

  protected formatMessage(
    logLevel: LogLevel,
    message: unknown,
    pidMessage: string,
    formattedLogLevel: string,
    contextMessage: string,
    timestampDiff: string
  ): string {
    const displayMessage = isRecord(message) && typeof message.message === 'string' ? message.message : message
    const requestId = getRequestId()
    const contextualMessage = requestId
      ? typeof displayMessage === 'string'
        ? `requestId=${requestId} ${displayMessage}`
        : isRecord(displayMessage)
          ? { ...displayMessage, requestId }
          : `requestId=${requestId} ${String(displayMessage)}`
      : displayMessage

    return super.formatMessage(
      logLevel,
      contextualMessage,
      pidMessage,
      formattedLogLevel,
      contextMessage,
      timestampDiff
    )
  }
}

export function createServiceLogger(serviceName: string): ServiceLogger {
  return new ServiceLogger(serviceName)
}

export function errorStack(error: unknown): string {
  if (!(error instanceof Error)) return 'Unknown error'
  return error.stack ?? `${error.name}: ${error.message}`
}

function readLogFormat(): 'json' | 'pretty' {
  const configured = (
    process.env.LOG_FORMAT ?? (process.env.NODE_ENV === 'production' ? 'json' : 'pretty')
  ).toLowerCase()
  if (configured === 'json' || configured === 'pretty') return configured
  throw new Error('LOG_FORMAT must be either json or pretty')
}

function readLogLevels(): LogLevel[] {
  const configured = (process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'production' ? 'log' : 'debug')).toLowerCase()

  switch (configured) {
    case 'verbose':
      return ['verbose', 'debug', 'log', 'warn', 'error', 'fatal']
    case 'debug':
      return ['debug', 'log', 'warn', 'error', 'fatal']
    case 'info':
    case 'log':
      return ['log', 'warn', 'error', 'fatal']
    case 'warn':
      return ['warn', 'error', 'fatal']
    case 'error':
      return ['error', 'fatal']
    case 'fatal':
      return ['fatal']
    default:
      throw new Error('LOG_LEVEL must be one of verbose, debug, info, log, warn, error, or fatal')
  }
}

function sanitize(value: unknown, seen = new WeakSet<object>(), depth = 0): unknown {
  if (typeof value === 'string') return sanitizeString(value)
  if (typeof value !== 'object' || value === null) return value
  if (depth >= 5) return '[Truncated]'
  if (seen.has(value)) return '[Circular]'

  seen.add(value)

  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeString(value.message),
      stack: value.stack ? sanitizeString(value.stack) : undefined
    }
  }

  if (Array.isArray(value)) return value.map((item) => sanitize(item, seen, depth + 1))

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SENSITIVE_KEY.test(key) ? '[REDACTED]' : sanitize(item, seen, depth + 1)
    ])
  )
}

function sanitizeString(value: string): string {
  let sanitized = value
    .replace(/\bBearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/\brefresh_token=[^;\s]+/gi, 'refresh_token=[REDACTED]')
    .replace(/\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9_]+\b/g, '[REDACTED]')
    .replace(/\bwhsec_[A-Za-z0-9_]+\b/g, '[REDACTED]')
    .replace(/([a-z][a-z\d+.-]*:\/\/)[^@\s/]+@/gi, '$1[REDACTED]@')

  for (const key of SENSITIVE_ENVIRONMENT_KEYS) {
    const secret = process.env[key]
    if (secret && secret.length >= 8) sanitized = sanitized.replaceAll(secret, '[REDACTED]')
  }

  return sanitized
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
