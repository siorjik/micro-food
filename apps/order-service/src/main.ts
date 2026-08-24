import 'dotenv/config'

import { Logger } from '@nestjs/common'
import { createOrderService } from './app.factory'

const logger = new Logger('Bootstrap')

async function bootstrap() {
  const app = await createOrderService()

  app.enableShutdownHooks()
  await app.listen()

  const address = process.env.ORDER_GRPC_URL ?? '0.0.0.0:5053'
  logger.log({ event: 'service.started', message: `🧾 Order Service running on ${address}`, address })
}
void bootstrap()
