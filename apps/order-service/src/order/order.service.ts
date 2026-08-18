import { Injectable } from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { RpcException } from '@nestjs/microservices'
import type { Order as OrderResponse } from '@food/contracts/order'
import { randomUUID } from 'node:crypto'
import { RabbitMqService } from '@food/messaging'
import type { Order as OrderRecord, OrderItem as OrderItemRecord } from '../db/schema'
import { OrderRepository } from '../repositories/order.repository'
import { CatalogClientService } from './catalog-client.service'
import { CreateOrderDto } from './dto/create-order.dto'

const MAX_MONEY_CENTS = 9_999_999_999

@Injectable()
export class OrderService {
  constructor(
    private readonly catalogClient: CatalogClientService,
    private readonly orderRepository: OrderRepository,
    private readonly rabbitMq: RabbitMqService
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

    const created = await this.orderRepository.create({
      order: { customerId, totalAmount: formatMoney(totalAmountCents) },
      items
    })

    await this.rabbitMq.publishOrderCreated({
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      orderId: created.order.id,
      amount: created.order.totalAmount
    })

    return mapOrder(created.order, created.items)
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
