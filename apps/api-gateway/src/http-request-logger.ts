import { Logger } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'

const logger = new Logger('HTTP')

export function httpRequestLogger(request: Request, response: Response, next: NextFunction): void {
  const startedAt = process.hrtime.bigint()

  response.once('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000
    const message = `${statusEmoji(response.statusCode)} ${request.method} ${request.path} status=${response.statusCode} duration=${durationMs.toFixed(1)}ms ip=${request.ip}`

    if (response.statusCode >= 500) {
      logger.error(message)
    } else if (response.statusCode >= 400) {
      logger.warn(message)
    } else {
      logger.log(message)
    }
  })

  next()
}

function statusEmoji(statusCode: number): string {
  if (statusCode >= 500) return '🔴'
  if (statusCode >= 400) return '🟠'
  if (statusCode >= 300) return '🟡'
  return '🟢'
}
