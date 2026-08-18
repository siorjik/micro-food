import { Controller } from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { RpcException } from '@nestjs/microservices'
import {
  type CheckResponse,
  type CreatePaymentIntentRequest,
  type CreatePaymentIntentResponse,
  type HandleStripeWebhookRequest,
  type HandleStripeWebhookResponse,
  type PaymentServiceController,
  PaymentServiceControllerMethods
} from '@food/contracts/payment'
import { StripePaymentService } from './stripe-payment.service'
import { StripeWebhookService } from './stripe-webhook.service'

@Controller()
@PaymentServiceControllerMethods()
export class PaymentController implements PaymentServiceController {
  constructor(
    private readonly stripePaymentService: StripePaymentService,
    private readonly stripeWebhookService: StripeWebhookService
  ) {}

  check(): CheckResponse {
    return { service: 'payment-service', status: 'ok' }
  }

  async createPaymentIntent(request: CreatePaymentIntentRequest): Promise<CreatePaymentIntentResponse> {
    try {
      const paymentIntent = await this.stripePaymentService.createPaymentIntent({
        amountCents: parseMoney(request.amount),
        orderId: request.orderId,
        idempotencyKey: `order:${request.orderId}:payment-intent:v1`
      })

      if (!paymentIntent.clientSecret) {
        throw new RpcException({ code: status.INTERNAL, message: 'Stripe did not return a client secret' })
      }

      return {
        paymentIntentId: paymentIntent.id,
        clientSecret: paymentIntent.clientSecret,
        status: paymentIntent.status
      }
    } catch (error: unknown) {
      if (error instanceof RpcException) throw error
      if (error instanceof RangeError || error instanceof TypeError) {
        throw new RpcException({ code: status.INVALID_ARGUMENT, message: error.message })
      }

      throw new RpcException({ code: status.UNAVAILABLE, message: 'Stripe payment creation failed' })
    }
  }

  handleStripeWebhook(request: HandleStripeWebhookRequest): Promise<HandleStripeWebhookResponse> {
    return this.stripeWebhookService.handle(request.payload, request.signature)
  }
}

function parseMoney(amount: string): number {
  const match = /^(0|[1-9]\d{0,5})\.(\d{2})$/.exec(amount)
  if (!match) throw new TypeError('amount must be a positive decimal with two fractional digits')

  const amountCents = Number(match[1]) * 100 + Number(match[2])
  if (amountCents <= 0) throw new RangeError('amount must be greater than zero')
  return amountCents
}
