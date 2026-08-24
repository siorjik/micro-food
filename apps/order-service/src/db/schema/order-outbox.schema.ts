import { index, integer, jsonb, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { ordersSchema } from './order.schema'

export const orderOutbox = ordersSchema.table(
  'outbox',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    routingKey: varchar('routing_key', { length: 255 }).notNull(),
    messageId: varchar('message_id', { length: 255 }).notNull(),
    payload: jsonb('payload').notNull(),
    attempts: integer('attempts').notNull().default(0),
    lastError: varchar('last_error', { length: 500 }),
    lockedBy: varchar('locked_by', { length: 255 }),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp('published_at', { withTimezone: true })
  },
  (table) => [
    uniqueIndex('order_outbox_message_id_unique').on(table.messageId),
    index('order_outbox_pending_idx').on(table.publishedAt, table.lockedUntil, table.createdAt)
  ]
)

export type OrderOutboxRecord = typeof orderOutbox.$inferSelect
