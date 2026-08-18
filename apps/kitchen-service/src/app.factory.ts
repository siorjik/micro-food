import { type INestMicroservice } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { type MicroserviceOptions, Transport } from '@nestjs/microservices'
import { KITCHEN_PROTO_PATH, KITCHEN_V1_PACKAGE_NAME } from '@food/contracts/kitchen'
import { AppModule } from './app.module'

export function createKitchenService(): Promise<INestMicroservice> {
  return NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    transport: Transport.GRPC,
    options: {
      package: KITCHEN_V1_PACKAGE_NAME,
      protoPath: KITCHEN_PROTO_PATH,
      url: process.env.KITCHEN_GRPC_URL ?? '0.0.0.0:5055'
    }
  })
}
