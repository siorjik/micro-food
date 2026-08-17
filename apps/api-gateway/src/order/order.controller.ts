import { Body, Controller, Headers, Post, UseGuards } from '@nestjs/common'
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger'
import type { Order } from '@food/contracts/order'
import type { Observable } from 'rxjs'
import { JwtAuthGuard } from '../auth/jwt-auth.guard'
import { CreateOrderDto } from './dto/create-order.dto'
import { OrderResponseDto } from './dto/order-response.dto'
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
}
