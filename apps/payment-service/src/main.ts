import 'dotenv/config'

import { createPaymentService } from './app.factory'

async function bootstrap() {
  const app = await createPaymentService()

  app.enableShutdownHooks()
  await app.listen()

  console.log('💳 payment service running on', process.env.PAYMENT_GRPC_URL ?? '0.0.0.0:5054')
}
void bootstrap()
