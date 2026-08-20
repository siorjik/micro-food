import { type FactoryProvider } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import Stripe from 'stripe'

export const STRIPE_CLIENT = Symbol('STRIPE_CLIENT')

export interface StripeClient {
  paymentIntents: Pick<Stripe['paymentIntents'], 'create' | 'retrieve'>
  webhooks: Pick<Stripe['webhooks'], 'constructEvent'>
}

export const stripeClientProvider: FactoryProvider<StripeClient> = {
  provide: STRIPE_CLIENT,
  inject: [ConfigService],
  useFactory: (configService: ConfigService): Stripe => {
    const secretKey = configService.getOrThrow<string>('STRIPE_SECRET_KEY').trim()

    if (!secretKey) {
      throw new Error('STRIPE_SECRET_KEY must not be empty')
    }

    return new Stripe(secretKey, {
      appInfo: {
        name: 'micro-food-payment-service',
        version: '0.0.1'
      },
      maxNetworkRetries: 2,
      timeout: 10_000
    })
  }
}
