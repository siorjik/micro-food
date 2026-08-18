import { Injectable, type OnModuleInit } from '@nestjs/common'
import { RabbitMqService, type PaymentSucceededEvent } from '@food/messaging'
import { OrderRepository } from '../repositories/order.repository'

@Injectable()
export class PaymentSucceededConsumer implements OnModuleInit {
  constructor(
    private readonly rabbitMq: RabbitMqService,
    private readonly orderRepository: OrderRepository
  ) {}

  async onModuleInit(): Promise<void> {
    await this.rabbitMq.consumePaymentSucceeded((event) => this.markOrderPaid(event))
  }

  private markOrderPaid(event: PaymentSucceededEvent): Promise<void> {
    return this.orderRepository.markPaid(event.orderId, event.amount)
  }
}
