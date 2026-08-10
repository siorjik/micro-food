import 'dotenv/config'

import { AUTH_PROTO_PATH } from '@food/contracts/auth'
import { createAuthService } from './app.factory'

async function bootstrap() {
  const app = await createAuthService()

  app.enableShutdownHooks()
  await app.listen()

  console.log('🔓 auth service running, protoPath', AUTH_PROTO_PATH)
}
void bootstrap()
