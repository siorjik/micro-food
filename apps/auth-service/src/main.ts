import 'dotenv/config'

import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { type MicroserviceOptions, Transport } from '@nestjs/microservices'
import { AUTH_PROTO_PATH, AUTH_V1_PACKAGE_NAME } from '@food/contracts/auth'

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    transport: Transport.GRPC,
    options: {
      package: AUTH_V1_PACKAGE_NAME,
      protoPath: AUTH_PROTO_PATH,
      url: process.env.AUTH_GRPC_URL ?? '0.0.0.0:5051'
    }
  })
  app.enableShutdownHooks()
  await app.listen()

  console.log('🔓 auth service running, protoPath', AUTH_PROTO_PATH)
}
void bootstrap()
