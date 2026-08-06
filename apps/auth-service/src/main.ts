import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'

import 'dotenv/config'

async function bootstrap() {
  const app = await NestFactory.create(AppModule)
  await app.listen(process.env.PORT ?? 8081)

  console.log('🚀 auth-service running on process.env.PORT', process.env.PORT)
}
void bootstrap()
