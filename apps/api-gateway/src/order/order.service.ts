import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  type OnModuleInit
} from '@nestjs/common'
import { Metadata, status } from '@grpc/grpc-js'
import type { ClientGrpc } from '@nestjs/microservices'
import { catchError, type Observable, throwError } from 'rxjs'
import type {
  CreateOrderRequest,
  Order,
  OrderPayment,
  OrderPaymentStatus,
  OrderServiceClient
} from '@food/contracts/order'
import { ORDER_SERVICE_NAME } from '@food/contracts/order'
import { ORDER_GRPC_CLIENT } from './order.constants'

@Injectable()
export class OrderService implements OnModuleInit {
  private orderClient!: OrderServiceClient

  constructor(@Inject(ORDER_GRPC_CLIENT) private readonly client: ClientGrpc) {}

  onModuleInit(): void {
    this.orderClient = this.client.getService<OrderServiceClient>(ORDER_SERVICE_NAME)
  }

  createOrder(request: CreateOrderRequest, authorization: string): Observable<Order> {
    const metadata = new Metadata()
    metadata.set('authorization', authorization)

    return this.orderClient
      .createOrder(request, metadata)
      .pipe(catchError((error: unknown) => throwError(() => mapGrpcError(error))))
  }

  createOrderPayment(orderId: string, authorization: string): Observable<OrderPayment> {
    const metadata = new Metadata()
    metadata.set('authorization', authorization)

    return this.orderClient
      .createOrderPayment({ orderId }, metadata)
      .pipe(catchError((error: unknown) => throwError(() => mapGrpcError(error))))
  }

  getOrderPayment(orderId: string, authorization: string): Observable<OrderPaymentStatus> {
    const metadata = new Metadata()
    metadata.set('authorization', authorization)

    return this.orderClient
      .getOrderPayment({ orderId }, metadata)
      .pipe(catchError((error: unknown) => throwError(() => mapGrpcError(error))))
  }
}

function mapGrpcError(error: unknown): Error {
  const code = getProperty(error, 'code')
  const details = getProperty(error, 'details')
  const message = typeof details === 'string' ? details : 'Order service request failed'

  switch (code) {
    case status.INVALID_ARGUMENT:
      return new BadRequestException(message)
    case status.UNAUTHENTICATED:
      return new UnauthorizedException(message)
    case status.PERMISSION_DENIED:
      return new ForbiddenException(message)
    case status.NOT_FOUND:
      return new NotFoundException(message)
    case status.FAILED_PRECONDITION:
      return new ConflictException(message)
    case status.UNAVAILABLE:
      return new ServiceUnavailableException('Order service is unavailable')
    default:
      return new InternalServerErrorException('Order service request failed')
  }
}

function getProperty(value: unknown, property: string): unknown {
  if (typeof value !== 'object' || value === null || !(property in value)) {
    return undefined
  }

  return value[property as keyof typeof value]
}
