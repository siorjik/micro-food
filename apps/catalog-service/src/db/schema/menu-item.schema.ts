import { sql } from 'drizzle-orm'
import { boolean, check, index, numeric, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { catalogSchema, categories } from './category.schema'

export const menuItems = catalogSchema.table(
  'menu_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 100 }).notNull(),
    description: varchar('description', { length: 500 }),
    price: numeric('price', { precision: 10, scale: 2 }).notNull(),
    isAvailable: boolean('is_available').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('menu_items_category_id_idx').on(table.categoryId),
    check(
      'menu_items_name_valid',
      sql`${table.name} = btrim(${table.name}) AND char_length(${table.name}) BETWEEN 2 AND 100`
    ),
    check('menu_items_price_valid', sql`${table.price} >= 0`)
  ]
)

export type MenuItem = typeof menuItems.$inferSelect
export type NewMenuItem = typeof menuItems.$inferInsert
