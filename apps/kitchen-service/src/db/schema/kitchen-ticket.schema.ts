import { index, pgSchema, timestamp, uuid } from 'drizzle-orm/pg-core'

export const kitchenSchema = pgSchema('kitchen')

export const kitchenTicketStatusEnum = kitchenSchema.enum('kitchen_ticket_status', [
  'queued',
  'preparing',
  'ready',
  'failed'
])

export const kitchenTickets = kitchenSchema.table(
  'kitchen_tickets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id').notNull(),
    status: kitchenTicketStatusEnum('status').notNull().default('queued'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    readyAt: timestamp('ready_at', { withTimezone: true })
  },
  (table) => [index('kitchen_tickets_order_id_idx').on(table.orderId)]
)

export type KitchenTicketStatus = (typeof kitchenTicketStatusEnum.enumValues)[number]
export type KitchenTicket = typeof kitchenTickets.$inferSelect
export type NewKitchenTicket = typeof kitchenTickets.$inferInsert
