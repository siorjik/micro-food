import { ValidationPipe, type INestMicroservice } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { type MicroserviceOptions, Transport } from '@nestjs/microservices'
import { ORDER_PROTO_PATH, ORDER_V1_PACKAGE_NAME } from '@food/contracts/order'
import { AppModule } from './app.module'

export async function createOrderService(): Promise<INestMicroservice> {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    transport: Transport.GRPC,
    options: {
      package: ORDER_V1_PACKAGE_NAME,
      protoPath: ORDER_PROTO_PATH,
      url: process.env.ORDER_GRPC_URL ?? '0.0.0.0:5053'
    }
  })

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true
    })
  )

  return app
}
