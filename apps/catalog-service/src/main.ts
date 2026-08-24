import 'dotenv/config'

import { Logger } from '@nestjs/common'
import { createCatalogService } from './app.factory'

const logger = new Logger('Bootstrap')

async function bootstrap() {
  const app = await createCatalogService()

  app.enableShutdownHooks()
  await app.listen()

  const address = process.env.CATALOG_GRPC_URL ?? '0.0.0.0:5052'
  logger.log({ event: 'service.started', message: `🍔 Catalog Service running on ${address}`, address })
}
void bootstrap()
