import { Module } from '@nestjs/common'
import { ClientsModule, Transport } from '@nestjs/microservices'
import { CATALOG_PROTO_PATH, CATALOG_V1_PACKAGE_NAME } from '@food/contracts/catalog'
import { DatabaseModule } from '../db'
import { OrderRepository } from '../repositories/order.repository'
import { CatalogClientService } from './catalog-client.service'
import { GrpcJwtAuthGuard } from './grpc-jwt-auth.guard'
import { CATALOG_GRPC_CLIENT } from './order.constants'
import { OrderController } from './order.controller'
import { OrderService } from './order.service'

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
      }
    ])
  ],
  controllers: [OrderController],
  providers: [OrderService, OrderRepository, CatalogClientService, GrpcJwtAuthGuard]
})
export class OrderModule {}
