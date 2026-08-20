import { Controller, UseGuards } from '@nestjs/common'
import { status, type Metadata } from '@grpc/grpc-js'
import { RpcException } from '@nestjs/microservices'
import type {
  CreateOrderPaymentRequest,
  GetOrderPaymentRequest,
  Order,
  OrderPayment,
  OrderPaymentStatus,
  OrderServiceController
} from '@food/contracts/order'
import { OrderServiceControllerMethods } from '@food/contracts/order'
import { CreateOrderDto } from './dto/create-order.dto'
import { AUTHENTICATED_USER_ID_METADATA, AUTHORIZATION_METADATA } from './grpc-auth.constants'
import { GrpcJwtAuthGuard } from './grpc-jwt-auth.guard'
import { OrderService } from './order.service'

@Controller()
@UseGuards(GrpcJwtAuthGuard)
@OrderServiceControllerMethods()
export class OrderController implements OrderServiceController {
  constructor(private readonly orderService: OrderService) {}

  createOrder(request: CreateOrderDto, metadata?: Metadata): Promise<Order> {
    return this.orderService.createOrder(
      getMetadataString(metadata, AUTHENTICATED_USER_ID_METADATA),
      request,
      getMetadataString(metadata, AUTHORIZATION_METADATA)
    )
  }

  createOrderPayment(request: CreateOrderPaymentRequest, metadata?: Metadata): Promise<OrderPayment> {
    return this.orderService.createOrderPayment(
      getMetadataString(metadata, AUTHENTICATED_USER_ID_METADATA),
      request.orderId
    )
  }

  getOrderPayment(request: GetOrderPaymentRequest, metadata?: Metadata): Promise<OrderPaymentStatus> {
    return this.orderService.getOrderPayment(
      getMetadataString(metadata, AUTHENTICATED_USER_ID_METADATA),
      request.orderId
    )
  }
}

function getMetadataString(metadata: Metadata | undefined, key: string): string {
  const value = metadata?.get(key)[0]

  if (typeof value !== 'string') {
    throw new RpcException({
      code: status.UNAUTHENTICATED,
      message: 'Access token is missing, invalid, or expired'
    })
  }

  return value
}
