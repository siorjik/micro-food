import { ValidationPipe, type INestMicroservice } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { type MicroserviceOptions, Transport } from '@nestjs/microservices'
import { CATALOG_PROTO_PATH, CATALOG_V1_PACKAGE_NAME } from '@food/contracts/catalog'
import { createServiceLogger, RequestContextInterceptor } from '@food/observability'
import { AppModule } from './app.module'

export async function createCatalogService(): Promise<INestMicroservice> {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    logger: createServiceLogger('catalog-service'),
    transport: Transport.GRPC,
    options: {
      package: CATALOG_V1_PACKAGE_NAME,
      protoPath: CATALOG_PROTO_PATH,
      url: process.env.CATALOG_GRPC_URL ?? '0.0.0.0:5052'
    }
  })

  app.useGlobalInterceptors(new RequestContextInterceptor())

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true
    })
  )

  return app
}
