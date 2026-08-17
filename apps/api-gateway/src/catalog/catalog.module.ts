import { Module } from '@nestjs/common'
import { ClientsModule, Transport } from '@nestjs/microservices'
import { CATALOG_PROTO_PATH, CATALOG_V1_PACKAGE_NAME } from '@food/contracts/catalog'
import { AuthModule } from '../auth/auth.module'
import { CATALOG_GRPC_CLIENT } from './catalog.constants'
import { CatalogController } from './catalog.controller'
import { CatalogService } from './catalog.service'

@Module({
  imports: [
    AuthModule,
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
  controllers: [CatalogController],
  providers: [CatalogService]
})
export class CatalogModule {}
