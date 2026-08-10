import 'dotenv/config'

import { createApiGateway } from './app.factory'

async function bootstrap() {
  const app = await createApiGateway()

  await app.listen(process.env.PORT ?? 8080)

  console.log('🚀 api-gateway running on process.env.PORT', process.env.PORT)
}
void bootstrap()
