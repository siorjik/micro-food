import { Logger } from '@nestjs/common'
import { createRequestId, REQUEST_ID_HEADER, runWithRequestId } from '@food/observability'
import type { NextFunction, Request, Response } from 'express'

const logger = new Logger('HTTP')

export function httpRequestLogger(request: Request, response: Response, next: NextFunction): void {
  const requestId = createRequestId(request.get(REQUEST_ID_HEADER))
  const startedAt = process.hrtime.bigint()
  let logged = false

  response.setHeader(REQUEST_ID_HEADER, requestId)

  const logCompletion = (aborted: boolean): void => {
    if (logged) return
    logged = true

    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000
    const message = `${statusEmoji(response.statusCode)} ${request.method} ${request.path} status=${response.statusCode} duration=${durationMs.toFixed(1)}ms ip=${request.ip}${aborted ? ' aborted=true' : ''}`
    const entry = {
      event: aborted ? 'http.request.aborted' : 'http.request.completed',
      message,
      method: request.method,
      path: request.path,
      statusCode: response.statusCode,
      durationMs: Number(durationMs.toFixed(1)),
      ip: request.ip,
      aborted
    }

    if (response.statusCode >= 500) {
      logger.error(entry)
    } else if (response.statusCode >= 400) {
      logger.warn(entry)
    } else {
      logger.log(entry)
    }
  }

  runWithRequestId(requestId, () => {
    response.once('finish', () => logCompletion(false))
    response.once('close', () => {
      if (!response.writableEnded) logCompletion(true)
    })

    next()
  })
}

function statusEmoji(statusCode: number): string {
  if (statusCode >= 500) return '🔴'
  if (statusCode >= 400) return '🟠'
  if (statusCode >= 300) return '🟡'
  return '🟢'
}
