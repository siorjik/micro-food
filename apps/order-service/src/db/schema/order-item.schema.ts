import { sql } from 'drizzle-orm'
import { check, index, integer, numeric, uuid, varchar } from 'drizzle-orm/pg-core'
import { orders, ordersSchema } from './order.schema'

export const orderItems = ordersSchema.table(
  'order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    menuItemId: uuid('menu_item_id').notNull(),
    nameSnapshot: varchar('name_snapshot', { length: 255 }).notNull(),
    unitPriceSnapshot: numeric('unit_price_snapshot', { precision: 10, scale: 2 }).notNull(),
    quantity: integer('quantity').notNull(),
    totalPrice: numeric('total_price', { precision: 10, scale: 2 }).notNull()
  },
  (table) => [
    index('order_items_order_id_idx').on(table.orderId),
    index('order_items_menu_item_id_idx').on(table.menuItemId),
    check(
      'order_items_name_snapshot_valid',
      sql.raw('"name_snapshot" = btrim("name_snapshot") AND char_length("name_snapshot") BETWEEN 1 AND 255')
    ),
    check('order_items_unit_price_snapshot_valid', sql.raw('"unit_price_snapshot" >= 0')),
    check('order_items_quantity_valid', sql.raw('"quantity" > 0')),
    check('order_items_total_price_valid', sql.raw('"total_price" >= 0'))
  ]
)

export type OrderItem = typeof orderItems.$inferSelect
export type NewOrderItem = typeof orderItems.$inferInsert
