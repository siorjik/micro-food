import { Controller } from '@nestjs/common'
import {
  type CheckResponse,
  type HandleStripeWebhookRequest,
  type HandleStripeWebhookResponse,
  type PaymentServiceController,
  PaymentServiceControllerMethods
} from '@food/contracts/payment'
import { StripeWebhookService } from './stripe-webhook.service'

@Controller()
@PaymentServiceControllerMethods()
export class PaymentController implements PaymentServiceController {
  constructor(private readonly stripeWebhookService: StripeWebhookService) {}

  check(): CheckResponse {
    return { service: 'payment-service', status: 'ok' }
  }

  handleStripeWebhook(request: HandleStripeWebhookRequest): HandleStripeWebhookResponse {
    return this.stripeWebhookService.handle(request.payload, request.signature)
  }
}
