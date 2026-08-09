import 'dotenv/config'

import { ValidationPipe, VersioningType } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import cookieParser from 'cookie-parser'
import { AppModule } from './app.module'
import { REFRESH_TOKEN_COOKIE } from './auth/auth.constants'

async function bootstrap() {
  const app = await NestFactory.create(AppModule)

  app.use(cookieParser())
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' })

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true
    })
  )
  app.setGlobalPrefix('/api')

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Micro Food API')
    .setDescription('Public HTTP API for the Micro Food platform')
    .setVersion('1.0')
    .addTag('Auth')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'access-token')
    .addCookieAuth(REFRESH_TOKEN_COOKIE, undefined, REFRESH_TOKEN_COOKIE)
    .build()
  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig)

  SwaggerModule.setup('docs', app, swaggerDocument)

  await app.listen(process.env.PORT ?? 8080)

  console.log('🚀 api-gateway running on process.env.PORT', process.env.PORT)
}
void bootstrap()
