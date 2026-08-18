import { Inject, Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { status } from '@grpc/grpc-js'
import { RpcException } from '@nestjs/microservices'
import type { HandleStripeWebhookResponse } from '@food/contracts/payment'
import { STRIPE_CLIENT, type StripeClient } from './stripe.provider'

@Injectable()
export class StripeWebhookService {
  private readonly webhookSecret: string

  constructor(
    @Inject(STRIPE_CLIENT) private readonly stripe: StripeClient,
    configService: ConfigService
  ) {
    this.webhookSecret = configService.getOrThrow<string>('STRIPE_WEBHOOK_SECRET').trim()

    if (!this.webhookSecret) {
      throw new Error('STRIPE_WEBHOOK_SECRET must not be empty')
    }
  }

  handle(payload: Uint8Array, signature: string): HandleStripeWebhookResponse {
    if (payload.byteLength === 0 || !signature.trim()) {
      invalidWebhook()
    }

    try {
      this.stripe.webhooks.constructEvent(Buffer.from(payload), signature, this.webhookSecret)
    } catch {
      invalidWebhook()
    }

    return { received: true }
  }
}

function invalidWebhook(): never {
  throw new RpcException({
    code: status.INVALID_ARGUMENT,
    message: 'Stripe webhook signature is invalid'
  })
}
