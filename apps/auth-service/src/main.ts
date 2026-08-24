import 'dotenv/config'

import { Logger } from '@nestjs/common'
import { createAuthService } from './app.factory'

const logger = new Logger('Bootstrap')

async function bootstrap() {
  const app = await createAuthService()

  app.enableShutdownHooks()
  await app.listen()

  const address = process.env.AUTH_GRPC_URL ?? '0.0.0.0:5051'
  logger.log({ event: 'service.started', message: `🔓 Auth Service running on ${address}`, address })
}
void bootstrap()
