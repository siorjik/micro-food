import { Controller, UseGuards } from '@nestjs/common'
import type {
  Category,
  CatalogServiceController,
  GetMenuResponse,
  GetMenuItemsByIdsResponse,
  MenuItem
} from '@food/contracts/catalog'
import { CatalogServiceControllerMethods } from '@food/contracts/catalog'
import { UserRole } from '@food/contracts/roles'
import { CatalogRoles } from './catalog-roles.decorator'
import { CatalogService } from './catalog.service'
import { CreateCategoryDto } from './dto/create-category.dto'
import { CreateMenuItemDto } from './dto/create-menu-item.dto'
import { GetMenuItemByIdDto, GetMenuItemsByIdsDto } from './dto/get-menu-item.dto'
import { GrpcJwtAuthGuard } from './grpc-jwt-auth.guard'
import { GrpcRolesGuard } from './grpc-roles.guard'

@Controller()
@UseGuards(GrpcJwtAuthGuard, GrpcRolesGuard)
@CatalogServiceControllerMethods()
export class CatalogController implements CatalogServiceController {
  constructor(private readonly catalogService: CatalogService) {}

  @CatalogRoles(UserRole.Admin, UserRole.Kitchen)
  createCategory(request: CreateCategoryDto): Promise<Category> {
    return this.catalogService.createCategory(request)
  }

  @CatalogRoles(UserRole.Admin, UserRole.Kitchen)
  createMenuItem(request: CreateMenuItemDto): Promise<MenuItem> {
    return this.catalogService.createMenuItem(request)
  }

  getMenu(): Promise<GetMenuResponse> {
    return this.catalogService.getMenu()
  }

  getMenuItemById(request: GetMenuItemByIdDto): Promise<MenuItem> {
    return this.catalogService.getMenuItemById(request.id)
  }

  getMenuItemsByIds(request: GetMenuItemsByIdsDto): Promise<GetMenuItemsByIdsResponse> {
    return this.catalogService.getMenuItemsByIds(request.ids)
  }
}
