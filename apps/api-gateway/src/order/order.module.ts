import { Module } from '@nestjs/common'
import { ClientsModule, Transport } from '@nestjs/microservices'
import { ORDER_PROTO_PATH, ORDER_V1_PACKAGE_NAME } from '@food/contracts/order'
import { AuthModule } from '../auth/auth.module'
import { ORDER_GRPC_CLIENT } from './order.constants'
import { OrderController } from './order.controller'
import { OrderService } from './order.service'

@Module({
  imports: [
    AuthModule,
    ClientsModule.register([
      {
        name: ORDER_GRPC_CLIENT,
        transport: Transport.GRPC,
        options: {
          package: ORDER_V1_PACKAGE_NAME,
          protoPath: ORDER_PROTO_PATH,
          url: process.env.ORDER_GRPC_URL ?? 'localhost:5053'
        }
      }
    ])
  ],
  controllers: [OrderController],
  providers: [OrderService]
})
export class OrderModule {}
