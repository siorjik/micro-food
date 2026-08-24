import { type INestMicroservice } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { type MicroserviceOptions, Transport } from '@nestjs/microservices'
import { KITCHEN_PROTO_PATH, KITCHEN_V1_PACKAGE_NAME } from '@food/contracts/kitchen'
import { createServiceLogger, RequestContextInterceptor } from '@food/observability'
import { AppModule } from './app.module'

export async function createKitchenService(): Promise<INestMicroservice> {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    logger: createServiceLogger('kitchen-service'),
    transport: Transport.GRPC,
    options: {
      package: KITCHEN_V1_PACKAGE_NAME,
      protoPath: KITCHEN_PROTO_PATH,
      url: process.env.KITCHEN_GRPC_URL ?? '0.0.0.0:5055'
    }
  })

  app.useGlobalInterceptors(new RequestContextInterceptor())

  return app
}
