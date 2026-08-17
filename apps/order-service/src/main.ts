import 'dotenv/config'

import { createOrderService } from './app.factory'

async function bootstrap() {
  const app = await createOrderService()
  const port = process.env.ORDER_PORT ?? 3001

  app.enableShutdownHooks()
  await app.listen(port)

  console.log('🧾 order service running on port', port)
}
void bootstrap()
