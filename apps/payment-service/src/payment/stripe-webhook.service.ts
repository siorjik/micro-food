import { Inject, Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { status } from '@grpc/grpc-js'
import { RpcException } from '@nestjs/microservices'
import type { HandleStripeWebhookResponse } from '@food/contracts/payment'
import { RabbitMqService } from '@food/messaging'
import { STRIPE_CLIENT, type StripeClient } from './stripe.provider'

@Injectable()
export class StripeWebhookService {
  private readonly webhookSecret: string

  constructor(
    @Inject(STRIPE_CLIENT) private readonly stripe: StripeClient,
    private readonly rabbitMq: RabbitMqService,
    configService: ConfigService
  ) {
    this.webhookSecret = configService.getOrThrow<string>('STRIPE_WEBHOOK_SECRET').trim()

    if (!this.webhookSecret) {
      throw new Error('STRIPE_WEBHOOK_SECRET must not be empty')
    }
  }

  async handle(payload: Uint8Array, signature: string): Promise<HandleStripeWebhookResponse> {
    if (payload.byteLength === 0 || !signature.trim()) {
      invalidWebhook()
    }

    let event

    try {
      event = this.stripe.webhooks.constructEvent(Buffer.from(payload), signature, this.webhookSecret)
    } catch {
      invalidWebhook()
    }

    if (event.type === 'payment_intent.succeeded') {
      const paymentIntent = event.data.object
      const orderId = paymentIntent.metadata.order_id

      if (isUuid(orderId)) {
        try {
          await this.rabbitMq.publishPaymentSucceeded({
            eventId: event.id,
            occurredAt: new Date(event.created * 1_000).toISOString(),
            orderId,
            paymentIntentId: paymentIntent.id,
            amount: formatMoney(paymentIntent.amount_received)
          })
        } catch {
          throw new RpcException({ code: status.UNAVAILABLE, message: 'Payment event publication failed' })
        }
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
