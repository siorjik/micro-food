import { Controller, Logger } from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { RpcException } from '@nestjs/microservices'
import {
  type CheckResponse,
  type CreatePaymentIntentRequest,
  type CreatePaymentIntentResponse,
  type HandleStripeWebhookRequest,
  type HandleStripeWebhookResponse,
  type GetPaymentRequest,
  type Payment,
  type PaymentServiceController,
  PaymentServiceControllerMethods
} from '@food/contracts/payment'
import { errorStack } from '@food/observability'
import { StripePaymentService } from './stripe-payment.service'
import { StripeWebhookService } from './stripe-webhook.service'
import { PaymentRepository } from '../repositories/payment.repository'

@Controller()
@PaymentServiceControllerMethods()
export class PaymentController implements PaymentServiceController {
  private readonly logger = new Logger(PaymentController.name)

  constructor(
    private readonly stripePaymentService: StripePaymentService,
    private readonly stripeWebhookService: StripeWebhookService,
    private readonly paymentRepository: PaymentRepository
  ) {}

  check(): CheckResponse {
    return { service: 'payment-service', status: 'ok' }
  }

  async createPaymentIntent(request: CreatePaymentIntentRequest): Promise<CreatePaymentIntentResponse> {
    try {
      this.logger.log({
        event: 'payment.intent.creation_started',
        message: `💳 Creating Stripe PaymentIntent orderId=${request.orderId} amount=${request.amount}`,
        orderId: request.orderId,
        amount: request.amount
      })

      const paymentIntent = await this.stripePaymentService.createPaymentIntent({
        amountCents: parseMoney(request.amount),
        orderId: request.orderId
      })

      if (!paymentIntent.clientSecret) {
        this.logger.error({
          event: 'payment.intent.client_secret_missing',
          message: `❌ Stripe PaymentIntent has no client secret orderId=${request.orderId} paymentIntentId=${paymentIntent.id}`,
          orderId: request.orderId,
          paymentIntentId: paymentIntent.id,
          paymentStatus: paymentIntent.status
        })
        throw new RpcException({ code: status.INTERNAL, message: 'Stripe did not return a client secret' })
      }

      this.logger.log({
        event: 'payment.intent.ready',
        message: `✅ Stripe PaymentIntent ready orderId=${request.orderId} paymentIntentId=${paymentIntent.id} status=${paymentIntent.status}`,
        orderId: request.orderId,
        paymentIntentId: paymentIntent.id,
        paymentStatus: paymentIntent.status
      })

      return {
        paymentIntentId: paymentIntent.id,
        clientSecret: paymentIntent.clientSecret,
        status: paymentIntent.status
      }
    } catch (error: unknown) {
      if (error instanceof RpcException) throw error
      if (error instanceof RangeError || error instanceof TypeError) {
        this.logger.warn({
          event: 'payment.intent.request_rejected',
          message: `⚠️ PaymentIntent request rejected orderId=${request.orderId}`,
          orderId: request.orderId,
          errorMessage: error.message
        })
        throw new RpcException({ code: status.INVALID_ARGUMENT, message: error.message })
      }

      this.logger.error(
        {
          event: 'payment.intent.creation_failed',
          message: `❌ Stripe PaymentIntent creation failed orderId=${request.orderId}`,
          orderId: request.orderId,
          errorMessage: error instanceof Error ? error.message : 'Unknown Stripe error'
        },
        errorStack(error)
      )
      throw new RpcException({ code: status.UNAVAILABLE, message: 'Stripe payment creation failed' })
    }
  }

  async getPayment(request: GetPaymentRequest): Promise<Payment> {
    const payment = await this.paymentRepository.getPayment(request.orderId)
    if (!payment) throw new RpcException({ code: status.NOT_FOUND, message: 'Payment not found' })

    return {
      orderId: payment.orderId,
      paymentIntentId: payment.stripePaymentIntentId ?? undefined,
      status: payment.status,
      retryable: payment.status === 'requires_payment_method',
      failureCode: payment.failureCode ?? undefined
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
