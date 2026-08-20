import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'

export class OrderPaymentStatusResponseDto {
  @ApiProperty({ format: 'uuid' })
  orderId!: string

  @ApiPropertyOptional({ example: 'pi_3Q...' })
  paymentIntentId?: string

  @ApiProperty({ example: 'requires_payment_method' })
  status!: string

  @ApiProperty({ description: 'Whether the existing PaymentIntent can accept another payment method' })
  retryable!: boolean

  @ApiPropertyOptional({ example: 'card_declined' })
  failureCode?: string
}
