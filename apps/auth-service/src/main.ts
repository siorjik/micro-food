import 'dotenv/config'

import { createAuthService } from './app.factory'

async function bootstrap() {
  const app = await createAuthService()

  app.enableShutdownHooks()
  await app.listen()

  console.log('🔓 auth service running on process.env.AUTH_GRPC_URL', process.env.AUTH_GRPC_URL)
}
void bootstrap()
