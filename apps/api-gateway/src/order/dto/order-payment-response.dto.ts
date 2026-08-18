import { ApiProperty } from '@nestjs/swagger'

export class OrderPaymentResponseDto {
  @ApiProperty({ example: 'pi_3Q...' })
  paymentIntentId!: string

  @ApiProperty({ description: 'Secret used by Stripe.js to confirm this PaymentIntent' })
  clientSecret!: string

  @ApiProperty({ example: 'requires_payment_method' })
  status!: string
}
