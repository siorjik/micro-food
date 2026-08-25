import { type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { RpcException } from '@nestjs/microservices'
import { createMetricsRegistry } from '@food/observability/metrics'
import { Counter, Gauge, Histogram, type Registry } from 'prom-client'
import { type Observable, finalize, tap } from 'rxjs'

export const authMetricsRegistry: Registry = createMetricsRegistry('auth-service')

const grpcRequests = new Counter({
  name: 'food_grpc_requests_total',
  help: 'Total gRPC handler executions completed by a Micro Food service.',
  labelNames: ['grpc_method', 'grpc_code'] as const,
  registers: [authMetricsRegistry]
})

const grpcRequestDuration = new Histogram({
  name: 'food_grpc_request_duration_seconds',
  help: 'Micro Food gRPC request duration in seconds.',
  labelNames: ['grpc_method', 'grpc_code'] as const,
  buckets: [0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [authMetricsRegistry]
})

const grpcRequestsInFlight = new Gauge({
  name: 'food_grpc_requests_in_flight',
  help: 'Micro Food gRPC requests currently in flight.',
  labelNames: ['grpc_method'] as const,
  registers: [authMetricsRegistry]
})

const authOperations = new Counter({
  name: 'food_auth_operations_total',
  help: 'Total Auth Service domain operations by safe, bounded outcome.',
  labelNames: ['operation', 'outcome'] as const,
  registers: [authMetricsRegistry]
})

const sessionRevocationOperations = new Counter({
  name: 'food_auth_session_revocation_operations_total',
  help: 'Total Auth Service session revocation operations by reason.',
  labelNames: ['reason'] as const,
  registers: [authMetricsRegistry]
})

type AuthOperationObservation =
  | ['access_check', 'rejected' | 'success']
  | ['login', 'invalid_credentials' | 'success']
  | ['logout', 'ignored' | 'revoked']
  | [
      'refresh',
      'invalid_session' | 'invalid_token' | 'reuse_detected' | 'rotation_conflict' | 'success' | 'user_missing'
    ]
  | ['register', 'duplicate' | 'success']
  | ['update_password', 'invalid_current_password' | 'not_found' | 'success' | 'unchanged_password']
  | ['update_user', 'duplicate' | 'invalid_input' | 'not_found' | 'success']
type SessionRevocationReason =
  'logout' | 'password_change' | 'refresh_reuse' | 'refresh_rotation_conflict' | 'refresh_user_missing'

export function recordAuthOperation(...[operation, outcome]: AuthOperationObservation): void {
  authOperations.inc({ operation, outcome })
}

export function recordSessionRevocation(reason: SessionRevocationReason): void {
  sessionRevocationOperations.inc({ reason })
}

export class AuthGrpcMetricsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const method = grpcMethod(context.getHandler().name)
    const startedAt = process.hrtime.bigint()
    let observed = false
    grpcRequestsInFlight.inc({ grpc_method: method })

    const observe = (code: string): void => {
      if (observed) return
      observed = true

      const labels = { grpc_method: method, grpc_code: code }
      const durationSeconds = Number(process.hrtime.bigint() - startedAt) / 1_000_000_000
      grpcRequests.inc(labels)
      grpcRequestDuration.observe(labels, durationSeconds)
    }

    return next.handle().pipe(
      tap({
        next: () => observe('OK'),
        error: (error: unknown) => observe(grpcCode(error))
      }),
      finalize(() => grpcRequestsInFlight.dec({ grpc_method: method }))
    )
  }
}

const METHODS: Readonly<Record<string, string>> = {
  check: 'Check',
  login: 'Login',
  logout: 'Logout',
  refresh: 'Refresh',
  register: 'Register',
  updatePassword: 'UpdatePassword',
  updateUser: 'UpdateUser'
}

function grpcMethod(handlerName: string): string {
  return METHODS[handlerName] ?? 'Unknown'
}

function grpcCode(error: unknown): string {
  const candidate = error instanceof RpcException ? error.getError() : error
  const code = numericCode(candidate)

  return GRPC_CODES[code] ?? 'UNKNOWN'
}

function numericCode(value: unknown): number {
  if (typeof value === 'object' && value !== null && 'code' in value && typeof value.code === 'number') {
    return value.code
  }

  return status.UNKNOWN
}

const GRPC_CODES: Readonly<Record<number, string>> = {
  [status.OK]: 'OK',
  [status.CANCELLED]: 'CANCELLED',
  [status.UNKNOWN]: 'UNKNOWN',
  [status.INVALID_ARGUMENT]: 'INVALID_ARGUMENT',
  [status.DEADLINE_EXCEEDED]: 'DEADLINE_EXCEEDED',
  [status.NOT_FOUND]: 'NOT_FOUND',
  [status.ALREADY_EXISTS]: 'ALREADY_EXISTS',
  [status.PERMISSION_DENIED]: 'PERMISSION_DENIED',
  [status.RESOURCE_EXHAUSTED]: 'RESOURCE_EXHAUSTED',
  [status.FAILED_PRECONDITION]: 'FAILED_PRECONDITION',
  [status.ABORTED]: 'ABORTED',
  [status.OUT_OF_RANGE]: 'OUT_OF_RANGE',
  [status.UNIMPLEMENTED]: 'UNIMPLEMENTED',
  [status.INTERNAL]: 'INTERNAL',
  [status.UNAVAILABLE]: 'UNAVAILABLE',
  [status.DATA_LOSS]: 'DATA_LOSS',
  [status.UNAUTHENTICATED]: 'UNAUTHENTICATED'
}
