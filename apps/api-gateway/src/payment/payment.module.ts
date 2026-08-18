import { Module } from '@nestjs/common'
import { ClientsModule, Transport } from '@nestjs/microservices'
import { PAYMENT_PROTO_PATH, PAYMENT_V1_PACKAGE_NAME } from '@food/contracts/payment'
import { PAYMENT_GRPC_CLIENT } from './payment.constants'
import { PaymentController } from './payment.controller'
import { PaymentService } from './payment.service'

@Module({
  imports: [
    ClientsModule.register([
      {
        name: PAYMENT_GRPC_CLIENT,
        transport: Transport.GRPC,
        options: {
          package: PAYMENT_V1_PACKAGE_NAME,
          protoPath: PAYMENT_PROTO_PATH,
          url: process.env.PAYMENT_GRPC_URL ?? 'localhost:5054'
        }
      }
    ])
  ],
  controllers: [PaymentController],
  providers: [PaymentService]
})
export class PaymentModule {}
