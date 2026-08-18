import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { status } from '@grpc/grpc-js'
import { RpcException } from '@nestjs/microservices'
import type { HandleStripeWebhookResponse } from '@food/contracts/payment'
import { PaymentEventPublisher } from './payment-event.publisher'
import { STRIPE_CLIENT, type StripeClient } from './stripe.provider'

@Injectable()
export class StripeWebhookService {
  private readonly logger = new Logger(StripeWebhookService.name)
  private readonly webhookSecret: string

  constructor(
    @Inject(STRIPE_CLIENT) private readonly stripe: StripeClient,
    private readonly paymentEvents: PaymentEventPublisher,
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

    if (event.type === 'payment_intent.succeeded') {
      const paymentIntent = event.data.object
      const orderId = paymentIntent.metadata.order_id

      if (isUuid(orderId)) {
        try {
          await this.paymentEvents.publishSucceeded({
            eventId: event.id,
            occurredAt: new Date(event.created * 1_000).toISOString(),
            orderId,
            paymentIntentId: paymentIntent.id,
            amount: formatMoney(paymentIntent.amount_received)
          })
          this.logger.log(
            `🐇 Payment success published eventId=${event.id} orderId=${orderId} paymentIntentId=${paymentIntent.id}`
          )
        } catch {
          this.logger.error(`❌ Payment success publication failed eventId=${event.id} orderId=${orderId}`)
          throw new RpcException({ code: status.UNAVAILABLE, message: 'Payment event publication failed' })
        }
      } else {
        this.logger.warn(`⚠️ Successful PaymentIntent has no managed order ID eventId=${event.id}`)
      }
    }

    return { received: true }
  }
}

function formatMoney(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
}

function isUuid(value: string | undefined): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  )
}

function invalidWebhook(): never {
  throw new RpcException({
    code: status.INVALID_ARGUMENT,
    message: 'Stripe webhook signature is invalid'
  })
}
