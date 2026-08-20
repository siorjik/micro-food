import { randomUUID } from 'node:crypto'
import { Inject, Injectable } from '@nestjs/common'
import { and, asc, eq, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm'
import {
  PAYMENT_CANCELED_ROUTING_KEY,
  PAYMENT_FAILED_ROUTING_KEY,
  PAYMENT_PROCESSING_ROUTING_KEY,
  PAYMENT_SUCCEEDED_ROUTING_KEY,
  parsePaymentStatusEvent,
  parsePaymentSucceededEvent,
  type PaymentStatusEvent,
  type PaymentSucceededEvent
} from '@food/messaging'
import { DATABASE_CONNECTION, type Database } from '../db'
import { paymentOutbox, payments, stripeWebhookEvents, type Payment, type PaymentStatus } from '../db/schema'

export interface StripePaymentState {
  eventId: string
  eventType: string
  eventCreatedAt: Date
  orderId: string | undefined
  paymentIntentId: string
  amountCents: number
  currency: string
  status: Exclude<PaymentStatus, 'creating' | 'requires_confirmation' | 'requires_action' | 'requires_capture'>
  failureCode?: string
}

export type WebhookApplyResult = 'applied' | 'duplicate' | 'stale' | 'unknown_payment' | 'mismatch'

export interface PaymentOutboxMessage {
  routingKey: string
  messageId: string
  payload: unknown
}

export interface PaymentCleanupResult {
  webhookEvents: number
  outboxMessages: number
  hasMore: boolean
}

@Injectable()
export class PaymentRepository {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Database) {}

  async reservePayment(orderId: string, amountCents: number, currency: string): Promise<Payment> {
    const [created] = await this.db
      .insert(payments)
      .values({
        orderId,
        amountCents,
        currency,
        idempotencyKey: `payment:${randomUUID()}:intent:v1`
      })
      .onConflictDoNothing({ target: payments.orderId })
      .returning()

    const payment = created ?? (await this.getPayment(orderId))
    if (!payment) throw new Error(`Could not create payment for order ${orderId}`)
    if (payment.amountCents !== amountCents || payment.currency !== currency) {
      throw new RangeError('Existing payment does not match the order amount and currency')
    }

    return payment
  }

  async getPayment(orderId: string): Promise<Payment | undefined> {
    const [payment] = await this.db.select().from(payments).where(eq(payments.orderId, orderId)).limit(1)
    return payment
  }

  async saveProviderIntent(paymentId: string, stripePaymentIntentId: string, status: PaymentStatus): Promise<Payment> {
    const [payment] = await this.db
      .update(payments)
      .set({ stripePaymentIntentId, status, updatedAt: new Date() })
      .where(eq(payments.id, paymentId))
      .returning()

    if (!payment) throw new Error(`Payment record disappeared: ${paymentId}`)
    return payment
  }

  applyWebhook(input: StripePaymentState): Promise<WebhookApplyResult> {
    return this.db.transaction(async (transaction) => {
      const [received] = await transaction
        .insert(stripeWebhookEvents)
        .values({
          eventId: input.eventId,
          type: input.eventType,
          objectId: input.paymentIntentId,
          eventCreatedAt: input.eventCreatedAt
        })
        .onConflictDoNothing({ target: stripeWebhookEvents.eventId })
        .returning({ eventId: stripeWebhookEvents.eventId })

      if (!received) return 'duplicate'

      let [payment] = await transaction
        .select()
        .from(payments)
        .where(eq(payments.stripePaymentIntentId, input.paymentIntentId))
        .limit(1)

      if (!payment && isUuid(input.orderId)) {
        const [reservedPayment] = await transaction
          .select()
          .from(payments)
          .where(
            and(
              eq(payments.orderId, input.orderId),
              isNull(payments.stripePaymentIntentId),
              eq(payments.status, 'creating'),
              eq(payments.amountCents, input.amountCents),
              eq(payments.currency, input.currency)
            )
          )
          .limit(1)

        if (reservedPayment) {
          const [recovered] = await transaction
            .update(payments)
            .set({ stripePaymentIntentId: input.paymentIntentId, updatedAt: new Date() })
            .where(and(eq(payments.id, reservedPayment.id), isNull(payments.stripePaymentIntentId)))
            .returning()
          payment = recovered
          if (!payment) {
            const [concurrentRecovery] = await transaction
              .select()
              .from(payments)
              .where(eq(payments.stripePaymentIntentId, input.paymentIntentId))
              .limit(1)
            payment = concurrentRecovery
          }
        }
      }

      if (!payment) {
        await setWebhookOutcome(transaction, input.eventId, 'unknown_payment')
        return 'unknown_payment'
      }

      if (
        input.orderId !== payment.orderId ||
        input.amountCents !== payment.amountCents ||
        input.currency !== payment.currency
      ) {
        await setWebhookOutcome(transaction, input.eventId, 'mismatch')
        return 'mismatch'
      }

      if (
        (payment.status === 'succeeded' && input.status !== 'succeeded') ||
        (payment.status === 'canceled' && input.status !== 'canceled') ||
        (payment.lastProviderEventCreatedAt && payment.lastProviderEventCreatedAt > input.eventCreatedAt)
      ) {
        await setWebhookOutcome(transaction, input.eventId, 'stale')
        return 'stale'
      }

      await transaction
        .update(payments)
        .set({
          status: input.status,
          failureCode: input.failureCode,
          lastProviderEventCreatedAt: input.eventCreatedAt,
          updatedAt: new Date()
        })
        .where(eq(payments.id, payment.id))

      const outboxEvent = createOutboxEvent(payment, input)
      await transaction.insert(paymentOutbox).values(outboxEvent)
      await setWebhookOutcome(transaction, input.eventId, 'applied')

      return 'applied'
    })
  }

  async publishPendingEvents(publish: (message: PaymentOutboxMessage) => Promise<void>, limit = 20): Promise<number> {
    const records = await this.db
      .select()
      .from(paymentOutbox)
      .where(isNull(paymentOutbox.publishedAt))
      .orderBy(asc(paymentOutbox.createdAt))
      .limit(limit)

    let published = 0
    for (const record of records) {
      try {
        await publish(record)
        await this.db
          .update(paymentOutbox)
          .set({ publishedAt: new Date(), lastError: null })
          .where(eq(paymentOutbox.id, record.id))
        published += 1
      } catch (error: unknown) {
        await this.db
          .update(paymentOutbox)
          .set({ attempts: sql`${paymentOutbox.attempts} + 1`, lastError: errorMessage(error).slice(0, 500) })
          .where(eq(paymentOutbox.id, record.id))
        throw error
      }
    }

    return published
  }

  async cleanupProcessedRecords(before: Date, limit = 1_000): Promise<PaymentCleanupResult> {
    const [oldWebhookEvents, oldOutboxMessages] = await Promise.all([
      this.db
        .select({ eventId: stripeWebhookEvents.eventId })
        .from(stripeWebhookEvents)
        .where(lt(stripeWebhookEvents.processedAt, before))
        .limit(limit),
      this.db
        .select({ id: paymentOutbox.id })
        .from(paymentOutbox)
        .where(and(isNotNull(paymentOutbox.publishedAt), lt(paymentOutbox.publishedAt, before)))
        .limit(limit)
    ])

    const [deletedWebhookEvents, deletedOutboxMessages] = await Promise.all([
      oldWebhookEvents.length === 0
        ? Promise.resolve([])
        : this.db
            .delete(stripeWebhookEvents)
            .where(
              inArray(
                stripeWebhookEvents.eventId,
                oldWebhookEvents.map(({ eventId }) => eventId)
              )
            )
            .returning({ eventId: stripeWebhookEvents.eventId }),
      oldOutboxMessages.length === 0
        ? Promise.resolve([])
        : this.db
            .delete(paymentOutbox)
            .where(
              inArray(
                paymentOutbox.id,
                oldOutboxMessages.map(({ id }) => id)
              )
            )
            .returning({ id: paymentOutbox.id })
    ])

    return {
      webhookEvents: deletedWebhookEvents.length,
      outboxMessages: deletedOutboxMessages.length,
      hasMore: deletedWebhookEvents.length === limit || deletedOutboxMessages.length === limit
    }
  }
}

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

function setWebhookOutcome(transaction: Transaction, eventId: string, outcome: string): Promise<unknown> {
  return transaction.update(stripeWebhookEvents).set({ outcome }).where(eq(stripeWebhookEvents.eventId, eventId))
}

function createOutboxEvent(payment: Payment, input: StripePaymentState) {
  if (input.status === 'succeeded') {
    const event: PaymentSucceededEvent = parsePaymentSucceededEvent({
      eventId: input.eventId,
      occurredAt: input.eventCreatedAt.toISOString(),
      orderId: payment.orderId,
      paymentIntentId: input.paymentIntentId,
      amount: formatMoney(input.amountCents)
    })
    return {
      routingKey: PAYMENT_SUCCEEDED_ROUTING_KEY,
      messageId: input.eventId,
      payload: event
    }
  }

  const routingKey =
    input.status === 'processing'
      ? PAYMENT_PROCESSING_ROUTING_KEY
      : input.status === 'canceled'
        ? PAYMENT_CANCELED_ROUTING_KEY
        : PAYMENT_FAILED_ROUTING_KEY
  const event: PaymentStatusEvent = parsePaymentStatusEvent({
    eventId: input.eventId,
    occurredAt: input.eventCreatedAt.toISOString(),
    orderId: payment.orderId,
    paymentIntentId: input.paymentIntentId,
    status: input.status,
    failureCode: input.failureCode
  })

  return { routingKey, messageId: input.eventId, payload: event }
}

function formatMoney(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
}

function isUuid(value: string | undefined): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  )
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown outbox error'
}
