import { Module } from '@nestjs/common'
import { PaymentController } from './payment.controller'
import { StripePaymentService } from './stripe-payment.service'
import { StripeWebhookService } from './stripe-webhook.service'
import { stripeClientProvider } from './stripe.provider'
import { OrderCreatedConsumer } from './order-created.consumer'

@Module({
  controllers: [PaymentController],
  providers: [stripeClientProvider, StripePaymentService, StripeWebhookService, OrderCreatedConsumer],
  exports: [StripePaymentService, StripeWebhookService]
})
export class PaymentModule {}
