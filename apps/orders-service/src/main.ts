import 'dotenv/config'

import { createOrdersService } from './app.factory'

async function bootstrap() {
  const app = await createOrdersService()
  const port = process.env.ORDERS_PORT ?? 3001

  app.enableShutdownHooks()
  await app.listen(port)

  console.log('🧾 orders service running on port', port)
}
void bootstrap()
