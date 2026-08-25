import 'dotenv/config'

import { Logger } from '@nestjs/common'
import { startMetricsServer } from '@food/observability/metrics'
import { createAuthService } from './app.factory'
import { authMetricsRegistry } from './auth-metrics'

const logger = new Logger('Bootstrap')

async function bootstrap() {
  const app = await createAuthService()

  app.enableShutdownHooks()
  await app.listen()

  const address = process.env.AUTH_GRPC_URL ?? '0.0.0.0:5051'
  logger.log({ event: 'service.started', message: `🔓 Auth Service running on ${address}`, address })

  if (metricsEnabled()) {
    const metricsPort = metricsPortFromEnvironment()
    await startMetricsServer(authMetricsRegistry, { port: metricsPort })
    logger.log({
      event: 'metrics.started',
      message: `📊 Prometheus metrics available internally on port ${metricsPort}`,
      port: metricsPort
    })
  }
}
void bootstrap()

function metricsEnabled(): boolean {
  const value = process.env.METRICS_ENABLED?.trim().toLowerCase() ?? 'true'
  if (value === 'true') return true
  if (value === 'false') return false
  throw new Error('METRICS_ENABLED must be true or false')
}

function metricsPortFromEnvironment(): number {
  const value = process.env.METRICS_PORT?.trim() ?? '9092'
  const port = Number(value)
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new Error('METRICS_PORT must be an integer between 1 and 65535')
  }
  return port
}
