import { Inject, Injectable } from '@nestjs/common'
import { asc, eq } from 'drizzle-orm'
import { DATABASE_CONNECTION, type Database } from '../db'
import { categories, type Category, type NewCategory } from '../db/schema'

export type CreateCategoryInput = Pick<NewCategory, 'name' | 'description'>

@Injectable()
export class CategoryRepository {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Database) {}

  async create(input: CreateCategoryInput): Promise<Category> {
    const [category] = await this.db.insert(categories).values(input).returning()

    return category
  }

  findAll(): Promise<Category[]> {
    return this.db.select().from(categories).orderBy(asc(categories.name))
  }

  async exists(id: string): Promise<boolean> {
    const [category] = await this.db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, id))
      .limit(1)

    return Boolean(category)
  }
}
