import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
  type OnModuleInit
} from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import type { ClientGrpc } from '@nestjs/microservices'
import { createRequestMetadata } from '@food/observability'
import {
  PAYMENT_SERVICE_NAME,
  type HandleStripeWebhookResponse,
  type PaymentServiceClient
} from '@food/contracts/payment'
import { catchError, type Observable, throwError } from 'rxjs'
import { PAYMENT_GRPC_CLIENT } from './payment.constants'

@Injectable()
export class PaymentService implements OnModuleInit {
  private paymentClient!: PaymentServiceClient

  constructor(@Inject(PAYMENT_GRPC_CLIENT) private readonly client: ClientGrpc) {}

  onModuleInit(): void {
    this.paymentClient = this.client.getService<PaymentServiceClient>(PAYMENT_SERVICE_NAME)
  }

  handleStripeWebhook(payload: Buffer, signature: string): Observable<HandleStripeWebhookResponse> {
    return this.paymentClient.handleStripeWebhook({ payload, signature }, createRequestMetadata()).pipe(
      catchError((error: unknown) => {
        return throwError(() => mapGrpcError(error))
      })
    )
  }
}

function mapGrpcError(error: unknown): Error {
  const code = getProperty(error, 'code')

  switch (code) {
    case status.INVALID_ARGUMENT:
      return new BadRequestException('Stripe webhook signature is invalid')
    case status.UNAVAILABLE:
      return new ServiceUnavailableException('Payment service is unavailable')
    default:
      return new InternalServerErrorException('Payment service request failed')
  }
}

function getProperty(value: unknown, property: string): unknown {
  if (typeof value !== 'object' || value === null || !(property in value)) {
    return undefined
  }

  return value[property as keyof typeof value]
}
