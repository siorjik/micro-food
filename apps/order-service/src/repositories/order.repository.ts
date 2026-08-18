import { Inject, Injectable } from '@nestjs/common'
import { and, eq } from 'drizzle-orm'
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

  async findByIdAndCustomerId(orderId: string, customerId: string): Promise<Order | undefined> {
    const [order] = await this.db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)))
      .limit(1)

    return order
  }

  async markPaid(orderId: string, totalAmount: string): Promise<'paid' | 'already_paid'> {
    const [updated] = await this.db
      .update(orders)
      .set({ status: 'paid' })
      .where(and(eq(orders.id, orderId), eq(orders.status, 'pending'), eq(orders.totalAmount, totalAmount)))
      .returning({ id: orders.id })

    if (updated) return 'paid'

    const [order] = await this.db.select().from(orders).where(eq(orders.id, orderId)).limit(1)
    if (order?.status === 'paid' && order.totalAmount === totalAmount) return 'already_paid'

    throw new Error(`Payment does not match a pending order: ${orderId}`)
  }
}
