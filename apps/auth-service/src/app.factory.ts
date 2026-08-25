import { ValidationPipe, type INestMicroservice } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { type MicroserviceOptions, Transport } from '@nestjs/microservices'
import { AUTH_PROTO_PATH, AUTH_V1_PACKAGE_NAME } from '@food/contracts/auth'
import { createServiceLogger, RequestContextInterceptor } from '@food/observability'
import { AppModule } from './app.module'
import { AuthGrpcMetricsInterceptor } from './auth-metrics'

export async function createAuthService(): Promise<INestMicroservice> {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    logger: createServiceLogger('auth-service'),
    transport: Transport.GRPC,
    options: {
      package: AUTH_V1_PACKAGE_NAME,
      protoPath: AUTH_PROTO_PATH,
      url: process.env.AUTH_GRPC_URL ?? '0.0.0.0:5051'
    }
  })

  app.useGlobalInterceptors(new RequestContextInterceptor(), new AuthGrpcMetricsInterceptor())

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true
    })
  )

  return app
}
