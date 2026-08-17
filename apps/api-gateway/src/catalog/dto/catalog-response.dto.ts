import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import type { Category, GetMenuItemsByIdsResponse, GetMenuResponse, MenuItem } from '@food/contracts/catalog'

export class MenuItemResponseDto implements MenuItem {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty({ format: 'uuid' })
  categoryId!: string

  @ApiProperty({ example: 'Margherita Pizza' })
  name!: string

  @ApiPropertyOptional()
  description?: string

  @ApiProperty({ example: '12.50' })
  price!: string

  @ApiProperty({ example: true })
  isAvailable!: boolean

  @ApiProperty({ format: 'date-time' })
  createdAt!: string

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string
}

export class CategoryResponseDto implements Category {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty({ example: 'Main Courses' })
  name!: string

  @ApiPropertyOptional()
  description?: string

  @ApiProperty({ format: 'date-time' })
  createdAt!: string

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string

  @ApiProperty({ type: [MenuItemResponseDto] })
  menuItems!: MenuItemResponseDto[]
}

export class MenuResponseDto implements GetMenuResponse {
  @ApiProperty({ type: [CategoryResponseDto] })
  categories!: CategoryResponseDto[]
}

export class MenuItemsResponseDto implements GetMenuItemsByIdsResponse {
  @ApiProperty({ type: [MenuItemResponseDto] })
  menuItems!: MenuItemResponseDto[]
}
