import 'dotenv/config'

import { createCatalogService } from './app.factory'

async function bootstrap() {
  const app = await createCatalogService()

  app.enableShutdownHooks()
  await app.listen(process.env.CATALOG_PORT ?? 3000)
}
void bootstrap()
