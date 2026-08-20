import { Module } from '@nestjs/common'
import { PaymentController } from './payment.controller'
import { DatabaseModule } from '../db'
import { PaymentRepository } from '../repositories/payment.repository'
import { PaymentOutboxPublisher } from './payment-outbox.publisher'
import { StripePaymentService } from './stripe-payment.service'
import { StripeWebhookService } from './stripe-webhook.service'
import { stripeClientProvider } from './stripe.provider'

@Module({
  imports: [DatabaseModule],
  controllers: [PaymentController],
  providers: [
    stripeClientProvider,
    StripePaymentService,
    StripeWebhookService,
    PaymentRepository,
    PaymentOutboxPublisher
  ],
  exports: [StripePaymentService, StripeWebhookService]
})
export class PaymentModule {}
