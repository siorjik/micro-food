import { Injectable } from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { RpcException } from '@nestjs/microservices'
import type {
  Category,
  CreateCategoryRequest,
  CreateMenuItemRequest,
  GetMenuItemsByIdsResponse,
  GetMenuResponse,
  MenuItem
} from '@food/contracts/catalog'
import type { Category as CategoryRecord, MenuItem as MenuItemRecord } from '../db/schema'
import { CategoryRepository } from '../repositories/category.repository'
import { MenuItemRepository } from '../repositories/menu-item.repository'

@Injectable()
export class CatalogService {
  constructor(
    private readonly categoryRepository: CategoryRepository,
    private readonly menuItemRepository: MenuItemRepository
  ) {}

  async createCategory(request: CreateCategoryRequest): Promise<Category> {
    return mapCategory(await this.categoryRepository.create(request), [])
  }

  async createMenuItem(request: CreateMenuItemRequest): Promise<MenuItem> {
    if (!(await this.categoryRepository.exists(request.categoryId))) {
      notFound('Category not found')
    }

    return mapMenuItem(
      await this.menuItemRepository.create({
        categoryId: request.categoryId,
        name: request.name,
        description: request.description,
        price: request.price,
        isAvailable: request.isAvailable
      })
    )
  }

  async getMenu(): Promise<GetMenuResponse> {
    const [categories, menuItems] = await Promise.all([
      this.categoryRepository.findAll(),
      this.menuItemRepository.findAvailable()
    ])
    const itemsByCategory = new Map<string, MenuItem[]>()

    for (const menuItem of menuItems) {
      const items = itemsByCategory.get(menuItem.categoryId) ?? []
      items.push(mapMenuItem(menuItem))
      itemsByCategory.set(menuItem.categoryId, items)
    }

    return {
      categories: categories.map((category) => mapCategory(category, itemsByCategory.get(category.id) ?? []))
    }
  }

  async getMenuItemById(id: string): Promise<MenuItem> {
    const menuItem = await this.menuItemRepository.findById(id)

    if (!menuItem) {
      notFound('Menu item not found')
    }

    return mapMenuItem(menuItem)
  }

  async getMenuItemsByIds(ids: string[]): Promise<GetMenuItemsByIdsResponse> {
    const uniqueIds = [...new Set(ids)]
    const menuItems = await this.menuItemRepository.findByIds(uniqueIds)
    const menuItemsById = new Map(menuItems.map((menuItem) => [menuItem.id, menuItem]))

    return {
      menuItems: uniqueIds.flatMap((id) => {
        const menuItem = menuItemsById.get(id)
        return menuItem ? [mapMenuItem(menuItem)] : []
      })
    }
  }
}

function mapCategory(category: CategoryRecord, menuItems: MenuItem[]): Category {
  return {
    id: category.id,
    name: category.name,
    description: category.description ?? undefined,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
    menuItems
  }
}

function mapMenuItem(menuItem: MenuItemRecord): MenuItem {
  return {
    id: menuItem.id,
    categoryId: menuItem.categoryId,
    name: menuItem.name,
    description: menuItem.description ?? undefined,
    price: menuItem.price,
    isAvailable: menuItem.isAvailable,
    createdAt: menuItem.createdAt.toISOString(),
    updatedAt: menuItem.updatedAt.toISOString()
  }
}

function notFound(message: string): never {
  throw new RpcException({ code: status.NOT_FOUND, message })
}
