import { Module } from '@nestjs/common'
import { ClientsModule, Transport } from '@nestjs/microservices'
import { CATALOG_PROTO_PATH, CATALOG_V1_PACKAGE_NAME } from '@food/contracts/catalog'
import { PAYMENT_PROTO_PATH, PAYMENT_V1_PACKAGE_NAME } from '@food/contracts/payment'
import { DatabaseModule } from '../db'
import { OrderOutboxRepository } from '../repositories/order-outbox.repository'
import { OrderRepository } from '../repositories/order.repository'
import { CatalogClientService } from './catalog-client.service'
import { GrpcJwtAuthGuard } from './grpc-jwt-auth.guard'
import { CATALOG_GRPC_CLIENT, PAYMENT_GRPC_CLIENT } from './order.constants'
import { OrderController } from './order.controller'
import { OrderOutboxPublisher } from './order-outbox.publisher'
import { OrderService } from './order.service'
import { PaymentClientService } from './payment-client.service'
import { PaymentSucceededConsumer } from './payment-succeeded.consumer'

@Module({
  imports: [
    DatabaseModule,
    ClientsModule.register([
      {
        name: CATALOG_GRPC_CLIENT,
        transport: Transport.GRPC,
        options: {
          package: CATALOG_V1_PACKAGE_NAME,
          protoPath: CATALOG_PROTO_PATH,
          url: process.env.CATALOG_GRPC_URL ?? 'localhost:5052'
        }
      },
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
  controllers: [OrderController],
  providers: [
    OrderService,
    OrderRepository,
    OrderOutboxRepository,
    OrderOutboxPublisher,
    CatalogClientService,
    PaymentClientService,
    PaymentSucceededConsumer,
    GrpcJwtAuthGuard
  ]
})
export class OrderModule {}
