import { Inject, Injectable } from '@nestjs/common'
import { asc, eq, inArray } from 'drizzle-orm'
import { DATABASE_CONNECTION, type Database } from '../db'
import { menuItems, type MenuItem, type NewMenuItem } from '../db/schema'

export type CreateMenuItemInput = Pick<NewMenuItem, 'categoryId' | 'name' | 'description' | 'price' | 'isAvailable'>

@Injectable()
export class MenuItemRepository {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Database) {}

  async create(input: CreateMenuItemInput): Promise<MenuItem> {
    const [menuItem] = await this.db.insert(menuItems).values(input).returning()

    return menuItem
  }

  findAvailable(): Promise<MenuItem[]> {
    return this.db.select().from(menuItems).where(eq(menuItems.isAvailable, true)).orderBy(asc(menuItems.name))
  }

  async findById(id: string): Promise<MenuItem | undefined> {
    const [menuItem] = await this.db.select().from(menuItems).where(eq(menuItems.id, id)).limit(1)

    return menuItem
  }

  findByIds(ids: string[]): Promise<MenuItem[]> {
    return this.db.select().from(menuItems).where(inArray(menuItems.id, ids))
  }
}
