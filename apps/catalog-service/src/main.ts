import 'dotenv/config'

import { createCatalogService } from './app.factory'

async function bootstrap() {
  const app = await createCatalogService()

  app.enableShutdownHooks()
  await app.listen()

  console.log('🍔 catalog service running on process.env.CATALOG_GRPC_URL', process.env.CATALOG_GRPC_URL)
}
void bootstrap()
