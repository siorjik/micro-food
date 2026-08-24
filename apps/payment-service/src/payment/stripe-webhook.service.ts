import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { status } from '@grpc/grpc-js'
import { RpcException } from '@nestjs/microservices'
import type { HandleStripeWebhookResponse } from '@food/contracts/payment'
import { errorStack } from '@food/observability'
import { PaymentRepository, type StripePaymentState } from '../repositories/payment.repository'
import { PaymentOutboxPublisher } from './payment-outbox.publisher'
import { STRIPE_CLIENT, type StripeClient } from './stripe.provider'

@Injectable()
export class StripeWebhookService {
  private readonly logger = new Logger(StripeWebhookService.name)
  private readonly webhookSecret: string

  constructor(
    @Inject(STRIPE_CLIENT) private readonly stripe: StripeClient,
    private readonly paymentRepository: PaymentRepository,
    private readonly outboxPublisher: PaymentOutboxPublisher,
    configService: ConfigService
  ) {
    this.webhookSecret = configService.getOrThrow<string>('STRIPE_WEBHOOK_SECRET').trim()

    if (!this.webhookSecret) {
      throw new Error('STRIPE_WEBHOOK_SECRET must not be empty')
    }
  }

  async handle(payload: Uint8Array, signature: string): Promise<HandleStripeWebhookResponse> {
    if (payload.byteLength === 0 || !signature.trim()) {
      this.logger.warn('⚠️ Stripe webhook rejected: payload or signature missing')
      invalidWebhook()
    }

    let event

    try {
      event = this.stripe.webhooks.constructEvent(Buffer.from(payload), signature, this.webhookSecret)
    } catch {
      this.logger.warn('⚠️ Stripe webhook rejected: signature verification failed')
      invalidWebhook()
    }

    this.logger.log(`📩 Stripe webhook verified eventId=${event.id} type=${event.type}`)

    const paymentState = mapManagedPaymentEvent(event)
    if (paymentState) {
      try {
        const result = await this.paymentRepository.applyWebhook(paymentState)
        if (result === 'applied') this.outboxPublisher.wake()
        if (result === 'unknown_payment' || result === 'mismatch') {
          this.logger.error(
            `❌ Stripe webhook quarantined eventId=${event.id} paymentIntentId=${paymentState.paymentIntentId} outcome=${result}`
          )
        } else {
          this.logger.log(
            `💾 Stripe webhook stored eventId=${event.id} paymentIntentId=${paymentState.paymentIntentId} outcome=${result}`
          )
        }
      } catch (error: unknown) {
        this.logger.error(`❌ Stripe webhook persistence failed eventId=${event.id}`, errorStack(error))
        throw new RpcException({ code: status.UNAVAILABLE, message: 'Payment event persistence failed' })
      }
    }

    return { received: true }
  }
}

function mapManagedPaymentEvent(
  event: ReturnType<StripeClient['webhooks']['constructEvent']>
): StripePaymentState | undefined {
  if (
    event.type !== 'payment_intent.succeeded' &&
    event.type !== 'payment_intent.payment_failed' &&
    event.type !== 'payment_intent.processing' &&
    event.type !== 'payment_intent.canceled'
  ) {
    return undefined
  }

  const paymentIntent = event.data.object
  const status =
    event.type === 'payment_intent.succeeded'
      ? 'succeeded'
      : event.type === 'payment_intent.payment_failed'
        ? 'requires_payment_method'
        : event.type === 'payment_intent.processing'
          ? 'processing'
          : 'canceled'

  return {
    eventId: event.id,
    eventType: event.type,
    eventCreatedAt: new Date(event.created * 1_000),
    orderId: paymentIntent.metadata.order_id,
    paymentIntentId: paymentIntent.id,
    amountCents: event.type === 'payment_intent.succeeded' ? paymentIntent.amount_received : paymentIntent.amount,
    currency: paymentIntent.currency,
    status,
    failureCode:
      event.type === 'payment_intent.payment_failed'
        ? (paymentIntent.last_payment_error?.decline_code ?? paymentIntent.last_payment_error?.code)
        : undefined
  }
}

function invalidWebhook(): never {
  throw new RpcException({
    code: status.INVALID_ARGUMENT,
    message: 'Stripe webhook signature is invalid'
  })
}
