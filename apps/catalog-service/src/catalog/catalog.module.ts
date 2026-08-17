import { Module } from '@nestjs/common'
import { DatabaseModule } from '../db'
import { CategoryRepository } from '../repositories/category.repository'
import { MenuItemRepository } from '../repositories/menu-item.repository'
import { CatalogController } from './catalog.controller'
import { CatalogService } from './catalog.service'
import { GrpcJwtAuthGuard } from './grpc-jwt-auth.guard'
import { GrpcRolesGuard } from './grpc-roles.guard'

@Module({
  imports: [DatabaseModule],
  controllers: [CatalogController],
  providers: [CatalogService, CategoryRepository, MenuItemRepository, GrpcJwtAuthGuard, GrpcRolesGuard]
})
export class CatalogModule {}
