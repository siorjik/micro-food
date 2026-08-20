import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common'
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger'
import type { Order, OrderPayment, OrderPaymentStatus } from '@food/contracts/order'
import type { Observable } from 'rxjs'
import { JwtAuthGuard } from '../auth/jwt-auth.guard'
import { CreateOrderDto } from './dto/create-order.dto'
import { OrderResponseDto } from './dto/order-response.dto'
import { OrderPaymentResponseDto } from './dto/order-payment-response.dto'
import { OrderPaymentStatusResponseDto } from './dto/order-payment-status-response.dto'
import { OrderService } from './order.service'

@ApiTags('orders')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('orders')
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  @Post()
  @ApiOperation({ summary: 'Create an order from current catalog menu items' })
  @ApiCreatedResponse({ type: OrderResponseDto })
  @ApiBadRequestResponse({ description: 'Order items are invalid' })
  @ApiNotFoundResponse({ description: 'A requested menu item was not found' })
  @ApiConflictResponse({ description: 'A requested menu item is unavailable' })
  @ApiUnauthorizedResponse()
  createOrder(@Body() request: CreateOrderDto, @Headers('authorization') authorization: string): Observable<Order> {
    return this.orderService.createOrder(request, authorization)
  }

  @Post(':orderId/payment')
  @ApiOperation({ summary: 'Create or retrieve the Stripe PaymentIntent for a pending order' })
  @ApiCreatedResponse({ type: OrderPaymentResponseDto })
  @ApiBadRequestResponse({ description: 'Order ID or stored total is invalid' })
  @ApiNotFoundResponse({ description: 'Order was not found' })
  @ApiConflictResponse({ description: 'Order is not pending' })
  @ApiUnauthorizedResponse()
  createOrderPayment(
    @Param('orderId', new ParseUUIDPipe({ version: '4' })) orderId: string,
    @Headers('authorization') authorization: string
  ): Observable<OrderPayment> {
    return this.orderService.createOrderPayment(orderId, authorization)
  }

  @Get(':orderId/payment')
  @ApiOperation({ summary: 'Get the current payment status for an owned order' })
  @ApiOkResponse({ type: OrderPaymentStatusResponseDto })
  @ApiNotFoundResponse({ description: 'Order or payment was not found' })
  @ApiUnauthorizedResponse()
  getOrderPayment(
    @Param('orderId', new ParseUUIDPipe({ version: '4' })) orderId: string,
    @Headers('authorization') authorization: string
  ): Observable<OrderPaymentStatus> {
    return this.orderService.getOrderPayment(orderId, authorization)
  }
}
