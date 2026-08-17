import { sql } from 'drizzle-orm'
import { check, index, numeric, pgSchema, timestamp, uuid } from 'drizzle-orm/pg-core'

export const ordersSchema = pgSchema('orders')

export const orderStatusEnum = ordersSchema.enum('order_status', ['pending', 'paid', 'preparing', 'ready', 'cancelled'])

export const orders = ordersSchema.table(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerId: uuid('customer_id').notNull(),
    status: orderStatusEnum('status').notNull().default('pending'),
    totalAmount: numeric('total_amount', { precision: 10, scale: 2 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('orders_customer_id_idx').on(table.customerId),
    check('orders_total_amount_valid', sql.raw('"total_amount" >= 0'))
  ]
)

export type OrderStatus = (typeof orderStatusEnum.enumValues)[number]
export type Order = typeof orders.$inferSelect
export type NewOrder = typeof orders.$inferInsert
