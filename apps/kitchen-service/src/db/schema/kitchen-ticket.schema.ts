import { pgSchema, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

export const kitchenSchema = pgSchema('kitchen')

export enum KitchenTicketStatus {
  Queued = 'queued',
  Preparing = 'preparing',
  Ready = 'ready',
  Failed = 'failed'
}

export const KITCHEN_TICKET_STATUSES = [
  KitchenTicketStatus.Queued,
  KitchenTicketStatus.Preparing,
  KitchenTicketStatus.Ready,
  KitchenTicketStatus.Failed
] as const

export const kitchenTicketStatusEnum = kitchenSchema.enum('kitchen_ticket_status', KITCHEN_TICKET_STATUSES)

export const kitchenTickets = kitchenSchema.table(
  'kitchen_tickets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id').notNull(),
    status: kitchenTicketStatusEnum('status').notNull().default(KitchenTicketStatus.Queued),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    readyAt: timestamp('ready_at', { withTimezone: true })
  },
  (table) => [uniqueIndex('kitchen_tickets_order_id_unique').on(table.orderId)]
)

export type KitchenTicket = typeof kitchenTickets.$inferSelect
export type NewKitchenTicket = typeof kitchenTickets.$inferInsert
