import { createMetricsRegistry } from '@food/observability/metrics'
import { Counter, Gauge, Histogram } from 'prom-client'
import type { NextFunction, Request, Response } from 'express'

export const gatewayMetricsRegistry = createMetricsRegistry('api-gateway')

const requests = new Counter({
  name: 'food_http_requests_total',
  help: 'Total HTTP requests completed by the API Gateway.',
  labelNames: ['method', 'route', 'status_code'] as const,
  registers: [gatewayMetricsRegistry]
})

const requestDuration = new Histogram({
  name: 'food_http_request_duration_seconds',
  help: 'API Gateway HTTP request duration in seconds.',
  labelNames: ['method', 'route', 'status_code'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [gatewayMetricsRegistry]
})

const requestsInFlight = new Gauge({
  name: 'food_http_requests_in_flight',
  help: 'API Gateway HTTP requests currently in flight.',
  registers: [gatewayMetricsRegistry]
})

const abortedRequests = new Counter({
  name: 'food_http_requests_aborted_total',
  help: 'Total API Gateway HTTP requests aborted before the response completed.',
  labelNames: ['method', 'route'] as const,
  registers: [gatewayMetricsRegistry]
})

export function gatewayHttpMetrics(request: Request, response: Response, next: NextFunction): void {
  const startedAt = process.hrtime.bigint()
  let observed = false
  requestsInFlight.inc()

  const observe = (aborted: boolean): void => {
    if (observed) return
    observed = true

    const labels = {
      method: request.method,
      route: normalizedRoute(request),
      status_code: String(response.statusCode)
    }
    const durationSeconds = Number(process.hrtime.bigint() - startedAt) / 1_000_000_000

    requests.inc(labels)
    requestDuration.observe(labels, durationSeconds)
    requestsInFlight.dec()
    if (aborted) abortedRequests.inc({ method: labels.method, route: labels.route })
  }

  response.once('finish', () => observe(false))
  response.once('close', () => {
    if (!response.writableEnded) observe(true)
  })

  next()
}

function normalizedRoute(request: Request): string {
  const route: unknown = request.route
  if (!isRecord(route)) return 'unmatched'

  const path = route['path']
  if (typeof path !== 'string') return 'unmatched'

  return `${request.baseUrl}${path}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
