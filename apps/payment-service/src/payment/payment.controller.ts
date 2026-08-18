import { Controller, Logger } from '@nestjs/common'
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
  private readonly logger = new Logger(PaymentController.name)

  constructor(
    private readonly stripePaymentService: StripePaymentService,
    private readonly stripeWebhookService: StripeWebhookService
  ) {}

  check(): CheckResponse {
    return { service: 'payment-service', status: 'ok' }
  }

  async createPaymentIntent(request: CreatePaymentIntentRequest): Promise<CreatePaymentIntentResponse> {
    try {
      this.logger.log(`💳 Creating Stripe PaymentIntent orderId=${request.orderId} amount=${request.amount}`)

      const paymentIntent = await this.stripePaymentService.createPaymentIntent({
        amountCents: parseMoney(request.amount),
        orderId: request.orderId,
        idempotencyKey: `order:${request.orderId}:payment-intent:v1`
      })

      if (!paymentIntent.clientSecret) {
        this.logger.error(
          `❌ Stripe PaymentIntent has no client secret orderId=${request.orderId} paymentIntentId=${paymentIntent.id}`
        )
        throw new RpcException({ code: status.INTERNAL, message: 'Stripe did not return a client secret' })
      }

      this.logger.log(
        `✅ Stripe PaymentIntent ready orderId=${request.orderId} paymentIntentId=${paymentIntent.id} status=${paymentIntent.status}`
      )

      return {
        paymentIntentId: paymentIntent.id,
        clientSecret: paymentIntent.clientSecret,
        status: paymentIntent.status
      }
    } catch (error: unknown) {
      if (error instanceof RpcException) throw error
      if (error instanceof RangeError || error instanceof TypeError) {
        this.logger.warn(`⚠️ PaymentIntent request rejected orderId=${request.orderId}`)
        throw new RpcException({ code: status.INVALID_ARGUMENT, message: error.message })
      }

      this.logger.error(`❌ Stripe PaymentIntent creation failed orderId=${request.orderId}`)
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
