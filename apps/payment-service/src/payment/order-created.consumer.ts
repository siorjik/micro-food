import { Injectable, type OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { RabbitMqService, type OrderCreatedEvent } from '@food/messaging'
import { StripePaymentService } from './stripe-payment.service'

@Injectable()
export class OrderCreatedConsumer implements OnModuleInit {
  private readonly stripeCurrency: string

  constructor(
    private readonly rabbitMq: RabbitMqService,
    private readonly stripePayment: StripePaymentService,
    configService: ConfigService
  ) {
    this.stripeCurrency = configService.get<string>('STRIPE_CURRENCY', 'usd').trim()
    if (!/^[a-z]{3}$/.test(this.stripeCurrency)) {
      throw new Error('STRIPE_CURRENCY must be a lowercase three-letter currency code')
    }
  }

  async onModuleInit(): Promise<void> {
    await this.rabbitMq.consumeOrderCreated((event) => this.createPayment(event))
  }

  private async createPayment(event: OrderCreatedEvent): Promise<void> {
    await this.stripePayment.createPaymentIntent({
      amountCents: parseMoney(event.amount),
      currency: this.stripeCurrency,
      orderId: event.orderId,
      idempotencyKey: `order:${event.orderId}:payment-intent:v1`
    })
  }
}

function parseMoney(amount: string): number {
  const [major, minor] = amount.split('.')
  const cents = Number(major) * 100 + Number(minor)

  if (!Number.isSafeInteger(cents)) throw new TypeError('Order amount is invalid')
  return cents
}
