import 'dotenv/config'

import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'

async function bootstrap() {
  const app = await NestFactory.create(AppModule)

  app.setGlobalPrefix('/api')

  await app.listen(process.env.PORT ?? 8080)

  console.log('🚀 api-gateway running on process.env.PORT', process.env.PORT)
}
void bootstrap()
