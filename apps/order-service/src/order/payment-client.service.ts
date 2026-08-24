import { Inject, Injectable, type OnModuleInit } from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { type ClientGrpc, RpcException } from '@nestjs/microservices'
import {
  PAYMENT_SERVICE_NAME,
  type CreatePaymentIntentResponse,
  type Payment,
  type PaymentServiceClient
} from '@food/contracts/payment'
import { createRequestMetadata } from '@food/observability'
import { firstValueFrom } from 'rxjs'
import { PAYMENT_GRPC_CLIENT } from './order.constants'

@Injectable()
export class PaymentClientService implements OnModuleInit {
  private paymentClient!: PaymentServiceClient

  constructor(@Inject(PAYMENT_GRPC_CLIENT) private readonly client: ClientGrpc) {}

  onModuleInit(): void {
    this.paymentClient = this.client.getService<PaymentServiceClient>(PAYMENT_SERVICE_NAME)
  }

  async createPaymentIntent(orderId: string, amount: string): Promise<CreatePaymentIntentResponse> {
    return this.call(() => this.paymentClient.createPaymentIntent({ orderId, amount }, createRequestMetadata()))
  }

  getPayment(orderId: string): Promise<Payment> {
    return this.call(() => this.paymentClient.getPayment({ orderId }, createRequestMetadata()))
  }

  private async call<T>(request: () => import('rxjs').Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(request())
    } catch (error: unknown) {
      const code = getProperty(error, 'code')
      const details = getProperty(error, 'details')

      throw new RpcException({
        code: typeof code === 'number' ? code : status.UNAVAILABLE,
        message: typeof details === 'string' ? details : 'Payment service is unavailable'
      })
    }
  }
}

function getProperty(value: unknown, property: string): unknown {
  if (typeof value !== 'object' || value === null || !(property in value)) return undefined
  return value[property as keyof typeof value]
}
