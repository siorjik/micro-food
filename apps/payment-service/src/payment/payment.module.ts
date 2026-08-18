import { Module } from '@nestjs/common'
import { PaymentController } from './payment.controller'
import { PaymentEventPublisher } from './payment-event.publisher'
import { StripePaymentService } from './stripe-payment.service'
import { StripeWebhookService } from './stripe-webhook.service'
import { stripeClientProvider } from './stripe.provider'

@Module({
  controllers: [PaymentController],
  providers: [stripeClientProvider, StripePaymentService, StripeWebhookService, PaymentEventPublisher],
  exports: [StripePaymentService, StripeWebhookService]
})
export class PaymentModule {}
