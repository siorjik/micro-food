import { Module } from '@nestjs/common'
import { ClientsModule, Transport } from '@nestjs/microservices'
import { KITCHEN_PROTO_PATH, KITCHEN_V1_PACKAGE_NAME } from '@food/contracts/kitchen'
import { AuthModule } from '../auth/auth.module'
import { KITCHEN_GRPC_CLIENT } from './kitchen.constants'
import { KitchenController } from './kitchen.controller'
import { KitchenService } from './kitchen.service'

@Module({
  imports: [
    AuthModule,
    ClientsModule.register([
      {
        name: KITCHEN_GRPC_CLIENT,
        transport: Transport.GRPC,
        options: {
          package: KITCHEN_V1_PACKAGE_NAME,
          protoPath: KITCHEN_PROTO_PATH,
          url: process.env.KITCHEN_GRPC_URL ?? 'localhost:5055'
        }
      }
    ])
  ],
  controllers: [KitchenController],
  providers: [KitchenService]
})
export class KitchenModule {}
