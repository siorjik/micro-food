import { createServer, type Server } from 'node:http'
import { collectDefaultMetrics, Registry } from 'prom-client'

export interface MetricsServerOptions {
  host?: string
  path?: string
  port: number
}

export interface MetricsServer {
  close: () => Promise<void>
}

export function createMetricsRegistry(service: string): Registry {
  if (!service.trim()) throw new Error('Metrics service name is required')

  const registry = new Registry()
  registry.setDefaultLabels({ service })
  collectDefaultMetrics({ register: registry })

  return registry
}

export async function startMetricsServer(registry: Registry, options: MetricsServerOptions): Promise<MetricsServer> {
  const host = options.host ?? '0.0.0.0'
  const path = options.path ?? '/metrics'
  validateMetricsServerOptions(options.port, path)

  const server = createServer((request, response) => {
    const requestPath = new URL(request.url ?? '/', 'http://metrics.local').pathname

    if (request.method !== 'GET' || requestPath !== path) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      response.end('Not found\n')
      return
    }

    void registry
      .metrics()
      .then((metrics) => {
        response.writeHead(200, { 'content-type': registry.contentType })
        response.end(metrics)
      })
      .catch(() => {
        response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
        response.end('Metrics collection failed\n')
      })
  })

  await listen(server, options.port, host)

  return {
    close: () => close(server)
  }
}

function validateMetricsServerOptions(port: number, path: string): void {
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new Error('Metrics port must be an integer between 1 and 65535')
  }
  if (!path.startsWith('/')) throw new Error('Metrics path must start with /')
}

function listen(server: Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error): void => reject(error)
    server.once('error', onError)
    server.listen(port, host, () => {
      server.off('error', onError)
      resolve()
    })
  })
}

function close(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error)
      else resolve()
    })
  })
}
