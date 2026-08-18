import { Inject, Injectable } from '@nestjs/common'
import type Stripe from 'stripe'
import { STRIPE_CLIENT, type StripeClient } from './stripe.provider'

const MAX_STRIPE_AMOUNT = 99_999_999
const CURRENCY_PATTERN = /^[a-z]{3}$/

export interface CreatePaymentIntentInput {
  amountCents: number
  currency: string
  orderId: string
  idempotencyKey: string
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
  constructor(@Inject(STRIPE_CLIENT) private readonly stripe: StripeClient) {}

  async createPaymentIntent(input: CreatePaymentIntentInput): Promise<CreatedPaymentIntent> {
    validateInput(input)

    const paymentIntent = await this.stripe.paymentIntents.create(
      {
        amount: input.amountCents,
        currency: input.currency,
        automatic_payment_methods: { enabled: true },
        metadata: { order_id: input.orderId }
      },
      { idempotencyKey: input.idempotencyKey }
    )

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

  if (!CURRENCY_PATTERN.test(input.currency)) {
    throw new TypeError('currency must be a lowercase three-letter ISO code')
  }

  if (!input.orderId.trim()) {
    throw new TypeError('orderId must not be empty')
  }

  if (!input.idempotencyKey.trim() || input.idempotencyKey.length > 255) {
    throw new TypeError('idempotencyKey must contain 1 to 255 characters')
  }
}
