import { sql } from 'drizzle-orm'
import { check, pgSchema, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'

export const catalogSchema = pgSchema('catalog')

export const categories = catalogSchema.table(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 100 }).notNull(),
    description: varchar('description', { length: 500 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    check(
      'categories_name_valid',
      sql`${table.name} = btrim(${table.name}) AND char_length(${table.name}) BETWEEN 2 AND 100`
    )
  ]
)

export type Category = typeof categories.$inferSelect
export type NewCategory = typeof categories.$inferInsert
