import 'dotenv/config'

import { createOrderService } from './app.factory'

async function bootstrap() {
  const app = await createOrderService()

  app.enableShutdownHooks()
  await app.listen()

  console.log('🧾 order service running on process.env.ORDER_GRPC_URL', process.env.ORDER_GRPC_URL)
}
void bootstrap()
