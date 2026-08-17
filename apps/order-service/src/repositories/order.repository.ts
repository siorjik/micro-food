import { Inject, Injectable } from '@nestjs/common'
import { DATABASE_CONNECTION, type Database } from '../db'
import { orderItems, orders, type NewOrder, type NewOrderItem, type Order, type OrderItem } from '../db/schema'

export interface CreateOrderInput {
  order: Pick<NewOrder, 'customerId' | 'totalAmount'>
  items: Array<Omit<NewOrderItem, 'id' | 'orderId'>>
}

export interface CreatedOrder {
  order: Order
  items: OrderItem[]
}

@Injectable()
export class OrderRepository {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Database) {}

  create(input: CreateOrderInput): Promise<CreatedOrder> {
    return this.db.transaction(async (transaction) => {
      const [order] = await transaction.insert(orders).values(input.order).returning()
      const items = await transaction
        .insert(orderItems)
        .values(input.items.map((item) => ({ ...item, orderId: order.id })))
        .returning()

      return { order, items }
    })
  }
}
