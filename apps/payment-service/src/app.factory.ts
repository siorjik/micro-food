import { type INestMicroservice } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { type MicroserviceOptions, Transport } from '@nestjs/microservices'
import { PAYMENT_PROTO_PATH, PAYMENT_V1_PACKAGE_NAME } from '@food/contracts/payment'
import { createServiceLogger, RequestContextInterceptor } from '@food/observability'
import { AppModule } from './app.module'

export async function createPaymentService(): Promise<INestMicroservice> {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    logger: createServiceLogger('payment-service'),
    transport: Transport.GRPC,
    options: {
      package: PAYMENT_V1_PACKAGE_NAME,
      protoPath: PAYMENT_PROTO_PATH,
      url: process.env.PAYMENT_GRPC_URL ?? '0.0.0.0:5054'
    }
  })

  app.useGlobalInterceptors(new RequestContextInterceptor())

  return app
}
