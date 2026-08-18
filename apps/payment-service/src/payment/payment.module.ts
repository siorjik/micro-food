import { Module } from '@nestjs/common'
import { PaymentController } from './payment.controller'
import { StripePaymentService } from './stripe-payment.service'
import { stripeClientProvider } from './stripe.provider'

@Module({
  controllers: [PaymentController],
  providers: [stripeClientProvider, StripePaymentService],
  exports: [StripePaymentService]
})
export class PaymentModule {}
