import 'dotenv/config'

import { Logger } from '@nestjs/common'
import { startMetricsServer } from '@food/observability/metrics'
import { createApiGateway } from './app.factory'
import { gatewayMetricsRegistry } from './gateway-metrics'

const logger = new Logger('Bootstrap')

async function bootstrap() {
  const app = await createApiGateway()

  await app.listen(process.env.PORT ?? 8080)

  const port = process.env.PORT ?? '8080'
  logger.log({ event: 'service.started', message: `🚀 API Gateway running on port ${port}`, port })

  if (metricsEnabled()) {
    const metricsPort = metricsPortFromEnvironment()
    await startMetricsServer(gatewayMetricsRegistry, { port: metricsPort })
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
  const value = process.env.METRICS_PORT?.trim() ?? '9091'
  const port = Number(value)
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new Error('METRICS_PORT must be an integer between 1 and 65535')
  }
  return port
}
