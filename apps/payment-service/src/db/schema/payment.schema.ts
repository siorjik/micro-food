import { sql } from 'drizzle-orm'
import { check, index, integer, jsonb, pgSchema, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'

export const paymentSchema = pgSchema('payment')

export const paymentStatusEnum = paymentSchema.enum('payment_status', [
  'creating',
  'requires_payment_method',
  'requires_confirmation',
  'requires_action',
  'processing',
  'requires_capture',
  'canceled',
  'succeeded'
])

export const payments = paymentSchema.table(
  'payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id').notNull(),
    stripePaymentIntentId: varchar('stripe_payment_intent_id', { length: 255 }),
    idempotencyKey: varchar('idempotency_key', { length: 255 }).notNull(),
    amountCents: integer('amount_cents').notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    status: paymentStatusEnum('status').notNull().default('creating'),
    failureCode: varchar('failure_code', { length: 255 }),
    lastProviderEventCreatedAt: timestamp('last_provider_event_created_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('payments_order_id_unique').on(table.orderId),
    uniqueIndex('payments_stripe_intent_id_unique').on(table.stripePaymentIntentId),
    uniqueIndex('payments_idempotency_key_unique').on(table.idempotencyKey),
    check('payments_amount_cents_valid', sql`${table.amountCents} > 0 AND ${table.amountCents} <= 99999999`),
    check('payments_currency_valid', sql`${table.currency} ~ '^[a-z]{3}$'`)
  ]
)

export const stripeWebhookEvents = paymentSchema.table(
  'stripe_webhook_events',
  {
    eventId: varchar('event_id', { length: 255 }).primaryKey(),
    type: varchar('type', { length: 255 }).notNull(),
    objectId: varchar('object_id', { length: 255 }).notNull(),
    eventCreatedAt: timestamp('event_created_at', { withTimezone: true }).notNull(),
    outcome: varchar('outcome', { length: 64 }).notNull().default('received'),
    processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index('stripe_webhook_events_object_idx').on(table.objectId)]
)

export const paymentOutbox = paymentSchema.table(
  'outbox',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    routingKey: varchar('routing_key', { length: 255 }).notNull(),
    messageId: varchar('message_id', { length: 255 }).notNull(),
    payload: jsonb('payload').notNull(),
    attempts: integer('attempts').notNull().default(0),
    lastError: varchar('last_error', { length: 500 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp('published_at', { withTimezone: true })
  },
  (table) => [
    uniqueIndex('payment_outbox_message_id_unique').on(table.messageId),
    index('payment_outbox_pending_idx').on(table.publishedAt, table.createdAt)
  ]
)

export type Payment = typeof payments.$inferSelect
export type PaymentStatus = (typeof paymentStatusEnum.enumValues)[number]
export type PaymentOutboxRecord = typeof paymentOutbox.$inferSelect
