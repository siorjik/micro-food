import 'dotenv/config'

import { Logger } from '@nestjs/common'
import { createPaymentService } from './app.factory'

const logger = new Logger('Bootstrap')

async function bootstrap() {
  const app = await createPaymentService()

  app.enableShutdownHooks()
  await app.listen()

  const address = process.env.PAYMENT_GRPC_URL ?? '0.0.0.0:5054'
  logger.log({ event: 'service.started', message: `💳 Payment Service running on ${address}`, address })
}
void bootstrap()
