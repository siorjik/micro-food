import 'dotenv/config'

import { Logger } from '@nestjs/common'
import { createKitchenService } from './app.factory'

const logger = new Logger('Bootstrap')

async function bootstrap() {
  const app = await createKitchenService()

  app.enableShutdownHooks()
  await app.listen()

  const address = process.env.KITCHEN_GRPC_URL ?? '0.0.0.0:5055'
  logger.log({ event: 'service.started', message: `👩‍🍳 Kitchen Service running on ${address}`, address })
}
void bootstrap()
