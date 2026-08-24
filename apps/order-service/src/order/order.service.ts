import { Injectable, Logger } from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { RpcException } from '@nestjs/microservices'
import type { Order as OrderResponse, OrderPayment, OrderPaymentStatus } from '@food/contracts/order'
import type { Order as OrderRecord, OrderItem as OrderItemRecord } from '../db/schema'
import { OrderRepository } from '../repositories/order.repository'
import { CatalogClientService } from './catalog-client.service'
import { CreateOrderDto } from './dto/create-order.dto'
import { PaymentClientService } from './payment-client.service'

const MAX_MONEY_CENTS = 99_999_999

@Injectable()
export class OrderService {
  private readonly logger = new Logger(OrderService.name)

  constructor(
    private readonly catalogClient: CatalogClientService,
    private readonly orderRepository: OrderRepository,
    private readonly paymentClient: PaymentClientService
  ) {}

  async createOrder(customerId: string, request: CreateOrderDto, authorization: string): Promise<OrderResponse> {
    validateUniqueMenuItems(request)

    const menuItems = await this.catalogClient.getMenuItemsByIds(
      request.items.map((item) => item.menuItemId),
      authorization
    )
    const menuItemsById = new Map(menuItems.map((item) => [item.id, item]))
    const missingIds = request.items
      .map((item) => item.menuItemId)
      .filter((menuItemId) => !menuItemsById.has(menuItemId))

    if (missingIds.length > 0) {
      throw new RpcException({ code: status.NOT_FOUND, message: `Menu items not found: ${missingIds.join(', ')}` })
    }

    const unavailableItems = menuItems.filter((item) => !item.isAvailable)

    if (unavailableItems.length > 0) {
      throw new RpcException({
        code: status.FAILED_PRECONDITION,
        message: `Menu items unavailable: ${unavailableItems.map((item) => item.id).join(', ')}`
      })
    }

    let totalAmountCents = 0
    const items = request.items.map((requestItem) => {
      const menuItem = menuItemsById.get(requestItem.menuItemId)!
      const unitPriceCents = parseMoney(menuItem.price)
      const totalPriceCents = unitPriceCents * requestItem.quantity

      if (!Number.isSafeInteger(totalPriceCents) || totalPriceCents > MAX_MONEY_CENTS) {
        invalidArgument('Order item total exceeds the supported amount')
      }

      totalAmountCents += totalPriceCents

      if (!Number.isSafeInteger(totalAmountCents) || totalAmountCents > MAX_MONEY_CENTS) {
        invalidArgument('Order total exceeds the supported amount')
      }

      return {
        menuItemId: menuItem.id,
        nameSnapshot: menuItem.name,
        unitPriceSnapshot: formatMoney(unitPriceCents),
        quantity: requestItem.quantity,
        totalPrice: formatMoney(totalPriceCents)
      }
    })

    if (totalAmountCents <= 0) {
      invalidArgument('Order total must be greater than zero')
    }

    const created = await this.orderRepository.create({
      order: { customerId, totalAmount: formatMoney(totalAmountCents) },
      items
    })

    this.logger.log({
      event: 'order.created',
      message: `🧾 Order created orderId=${created.order.id} items=${created.items.length} total=${created.order.totalAmount} status=${created.order.status}`,
      orderId: created.order.id,
      itemCount: created.items.length,
      totalAmount: created.order.totalAmount,
      orderStatus: created.order.status
    })

    return mapOrder(created.order, created.items)
  }

  async createOrderPayment(customerId: string, orderId: string): Promise<OrderPayment> {
    const order = await this.getPayableOrder(customerId, orderId)

    parseStoredMoney(order.totalAmount)
    this.logger.log({
      event: 'order.payment.requested',
      message: `💳 Requesting PaymentIntent orderId=${order.id} total=${order.totalAmount}`,
      orderId: order.id,
      totalAmount: order.totalAmount
    })

    const payment = await this.paymentClient.createPaymentIntent(order.id, order.totalAmount)
    this.logger.log({
      event: 'order.payment.ready',
      message: `✅ PaymentIntent ready orderId=${order.id} paymentIntentId=${payment.paymentIntentId} status=${payment.status}`,
      orderId: order.id,
      paymentIntentId: payment.paymentIntentId,
      paymentStatus: payment.status
    })

    return payment
  }

  async getOrderPayment(customerId: string, orderId: string): Promise<OrderPaymentStatus> {
    await this.getPayableOrder(customerId, orderId, false)
    return this.paymentClient.getPayment(orderId)
  }

  private async getPayableOrder(customerId: string, orderId: string, requirePending = true): Promise<OrderRecord> {
    if (!isUuid(orderId)) invalidArgument('Order ID must be a UUID')

    const order = await this.orderRepository.findByIdAndCustomerId(orderId, customerId)

    if (!order) {
      throw new RpcException({ code: status.NOT_FOUND, message: 'Order not found' })
    }

    if (requirePending && order.status !== 'pending') {
      throw new RpcException({ code: status.FAILED_PRECONDITION, message: 'Only pending orders can be paid' })
    }

    return order
  }
}

function validateUniqueMenuItems(request: CreateOrderDto): void {
  const ids = request.items.map((item) => item.menuItemId)

  if (new Set(ids).size !== ids.length) {
    invalidArgument('Each menu item may appear only once')
  }
}

function parseMoney(value: string): number {
  const match = /^(0|[1-9]\d{0,7})(?:\.(\d{1,2}))?$/.exec(value)

  if (!match) {
    invalidArgument('Catalog returned an invalid menu item price')
  }

  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))

  if (!Number.isSafeInteger(cents) || cents > MAX_MONEY_CENTS) {
    invalidArgument('Catalog returned an unsupported menu item price')
  }

  return cents
}

function formatMoney(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
}

function parseStoredMoney(value: string): number {
  const match = /^(0|[1-9]\d{0,7})\.(\d{2})$/.exec(value)
  if (!match) invalidArgument('Order has an invalid total amount')

  const cents = Number(match[1]) * 100 + Number(match[2])
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_MONEY_CENTS) {
    invalidArgument('Order has an unsupported total amount')
  }

  return cents
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function mapOrder(order: OrderRecord, items: OrderItemRecord[]): OrderResponse {
  return {
    id: order.id,
    customerId: order.customerId,
    status: order.status,
    totalAmount: order.totalAmount,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    items: items.map((item) => ({
      id: item.id,
      menuItemId: item.menuItemId,
      nameSnapshot: item.nameSnapshot,
      unitPriceSnapshot: item.unitPriceSnapshot,
      quantity: item.quantity,
      totalPrice: item.totalPrice
    }))
  }
}

function invalidArgument(message: string): never {
  throw new RpcException({ code: status.INVALID_ARGUMENT, message })
}
