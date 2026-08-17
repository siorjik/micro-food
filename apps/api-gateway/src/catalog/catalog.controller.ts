import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common'
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger'
import type { Category, GetMenuItemsByIdsResponse, GetMenuResponse, MenuItem } from '@food/contracts/catalog'
import { UserRole } from '@food/contracts/roles'
import type { Observable } from 'rxjs'
import { JwtAuthGuard } from '../auth/jwt-auth.guard'
import { Roles } from '../auth/roles.decorator'
import { RolesGuard } from '../auth/roles.guard'
import { CatalogService } from './catalog.service'
import { CreateCategoryDto } from './dto/create-category.dto'
import { CreateMenuItemDto } from './dto/create-menu-item.dto'
import {
  CategoryResponseDto,
  MenuItemResponseDto,
  MenuItemsResponseDto,
  MenuResponseDto
} from './dto/catalog-response.dto'
import { GetMenuItemsQueryDto } from './dto/get-menu-items-query.dto'

@ApiTags('catalog')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Post('categories')
  @UseGuards(RolesGuard)
  @Roles(UserRole.Admin, UserRole.Kitchen)
  @ApiOperation({ summary: 'Create a catalog category' })
  @ApiCreatedResponse({ type: CategoryResponseDto })
  @ApiBadRequestResponse({ description: 'Category data is invalid' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  createCategory(
    @Body() request: CreateCategoryDto,
    @Headers('authorization') authorization: string
  ): Observable<Category> {
    return this.catalogService.createCategory(request, authorization)
  }

  @Post('menu-items')
  @UseGuards(RolesGuard)
  @Roles(UserRole.Admin, UserRole.Kitchen)
  @ApiOperation({ summary: 'Create a catalog menu item' })
  @ApiCreatedResponse({ type: MenuItemResponseDto })
  @ApiBadRequestResponse({ description: 'Menu-item data is invalid' })
  @ApiNotFoundResponse({ description: 'Category not found' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  createMenuItem(
    @Body() request: CreateMenuItemDto,
    @Headers('authorization') authorization: string
  ): Observable<MenuItem> {
    return this.catalogService.createMenuItem(request, authorization)
  }

  @Get('menu')
  @ApiOperation({ summary: 'Get categories and their available menu items' })
  @ApiOkResponse({ type: MenuResponseDto })
  @ApiUnauthorizedResponse()
  getMenu(@Headers('authorization') authorization: string): Observable<GetMenuResponse> {
    return this.catalogService.getMenu(authorization)
  }

  @Get('menu-items')
  @ApiOperation({ summary: 'Get multiple menu items by ID' })
  @ApiOkResponse({ type: MenuItemsResponseDto })
  @ApiBadRequestResponse({ description: 'One to 100 valid UUIDs are required' })
  @ApiUnauthorizedResponse()
  getMenuItemsByIds(
    @Query() query: GetMenuItemsQueryDto,
    @Headers('authorization') authorization: string
  ): Observable<GetMenuItemsByIdsResponse> {
    return this.catalogService.getMenuItemsByIds(query.ids, authorization)
  }

  @Get('menu-items/:id')
  @ApiOperation({ summary: 'Get one menu item by ID' })
  @ApiOkResponse({ type: MenuItemResponseDto })
  @ApiNotFoundResponse({ description: 'Menu item not found' })
  @ApiUnauthorizedResponse()
  getMenuItemById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Headers('authorization') authorization: string
  ): Observable<MenuItem> {
    return this.catalogService.getMenuItemById(id, authorization)
  }
}
