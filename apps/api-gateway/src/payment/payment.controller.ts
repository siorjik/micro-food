import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  type RawBodyRequest,
  Req
} from '@nestjs/common'
import { ApiExcludeEndpoint } from '@nestjs/swagger'
import { SkipThrottle } from '@nestjs/throttler'
import type { HandleStripeWebhookResponse } from '@food/contracts/payment'
import type { Request } from 'express'
import type { Observable } from 'rxjs'
import { PaymentService } from './payment.service'

@Controller('payments')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @Post('stripe/webhook')
  @HttpCode(HttpStatus.OK)
  @SkipThrottle()
  @ApiExcludeEndpoint()
  handleStripeWebhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string | undefined
  ): Observable<HandleStripeWebhookResponse> {
    if (!request.rawBody || !signature) {
      throw new BadRequestException('Stripe webhook payload or signature is missing')
    }

    return this.paymentService.handleStripeWebhook(request.rawBody, signature)
  }
}
