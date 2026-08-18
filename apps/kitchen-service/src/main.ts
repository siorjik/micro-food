import 'dotenv/config'

import { createKitchenService } from './app.factory'

async function bootstrap() {
  const app = await createKitchenService()

  app.enableShutdownHooks()
  await app.listen()

  console.log('👩‍🍳 kitchen service running on', process.env.KITCHEN_GRPC_URL ?? '0.0.0.0:5055')
}
void bootstrap()
