import { Inject, Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type Stripe from 'stripe'
import { PaymentRepository } from '../repositories/payment.repository'
import { STRIPE_CLIENT, type StripeClient } from './stripe.provider'

const MAX_STRIPE_AMOUNT = 99_999_999
const CURRENCY_PATTERN = /^[a-z]{3}$/
const IDEMPOTENCY_RECOVERY_WINDOW_MS = 23 * 60 * 60 * 1_000

export interface CreatePaymentIntentInput {
  amountCents: number
  orderId: string
}

export interface CreatedPaymentIntent {
  id: string
  amountCents: number
  currency: string
  status: Stripe.PaymentIntent.Status
  clientSecret: string | null
}

@Injectable()
export class StripePaymentService {
  private readonly currency: string

  constructor(
    @Inject(STRIPE_CLIENT) private readonly stripe: StripeClient,
    private readonly paymentRepository: PaymentRepository,
    configService: ConfigService
  ) {
    this.currency = configService.get<string>('STRIPE_CURRENCY', 'usd').trim()

    if (!CURRENCY_PATTERN.test(this.currency)) {
      throw new Error('STRIPE_CURRENCY must be a lowercase three-letter currency code')
    }
  }

  async createPaymentIntent(input: CreatePaymentIntentInput): Promise<CreatedPaymentIntent> {
    validateInput(input)

    const payment = await this.paymentRepository.reservePayment(input.orderId, input.amountCents, this.currency)
    if (!payment.stripePaymentIntentId && Date.now() - payment.createdAt.getTime() >= IDEMPOTENCY_RECOVERY_WINDOW_MS) {
      throw new Error('PaymentIntent creation requires reconciliation before retry')
    }
    const paymentIntent = payment.stripePaymentIntentId
      ? await this.stripe.paymentIntents.retrieve(payment.stripePaymentIntentId)
      : await this.stripe.paymentIntents.create(
          {
            amount: input.amountCents,
            currency: this.currency,
            automatic_payment_methods: { enabled: true },
            metadata: { order_id: input.orderId }
          },
          { idempotencyKey: payment.idempotencyKey }
        )

    if (paymentIntent.status === 'canceled') {
      throw new TypeError('The payment is canceled and cannot be retried')
    }

    await this.paymentRepository.saveProviderIntent(payment.id, paymentIntent.id, paymentIntent.status)

    return {
      id: paymentIntent.id,
      amountCents: paymentIntent.amount,
      currency: paymentIntent.currency,
      status: paymentIntent.status,
      clientSecret: paymentIntent.client_secret
    }
  }
}

function validateInput(input: CreatePaymentIntentInput): void {
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0 || input.amountCents > MAX_STRIPE_AMOUNT) {
    throw new RangeError(`amountCents must be an integer between 1 and ${MAX_STRIPE_AMOUNT}`)
  }

  if (!input.orderId.trim()) {
    throw new TypeError('orderId must not be empty')
  }
}
