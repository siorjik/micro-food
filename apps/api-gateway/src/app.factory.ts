import { ValidationPipe, VersioningType, type INestApplication } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { createServiceLogger } from '@food/observability'
import cookieParser from 'cookie-parser'
import { AppModule } from './app.module'
import { REFRESH_TOKEN_COOKIE } from './auth/auth.constants'
import { gatewayHttpMetrics } from './gateway-metrics'
import { httpRequestLogger } from './http-request-logger'

export async function createApiGateway(): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, {
    logger: createServiceLogger('api-gateway'),
    rawBody: true
  })

  configureApiGateway(app)

  return app
}

export function configureApiGateway(app: INestApplication): void {
  app.use(gatewayHttpMetrics)
  app.use(httpRequestLogger)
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
}
