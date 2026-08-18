import { Injectable, Logger, type OnModuleInit } from '@nestjs/common'
import { RabbitMqService, type PaymentSucceededEvent } from '@food/messaging'
import { OrderRepository } from '../repositories/order.repository'

@Injectable()
export class PaymentSucceededConsumer implements OnModuleInit {
  private readonly logger = new Logger(PaymentSucceededConsumer.name)

  constructor(
    private readonly rabbitMq: RabbitMqService,
    private readonly orderRepository: OrderRepository
  ) {}

  async onModuleInit(): Promise<void> {
    await this.rabbitMq.consumePaymentSucceeded((event) => this.markOrderPaid(event))
  }

  private async markOrderPaid(event: PaymentSucceededEvent): Promise<void> {
    this.logger.log(
      `🐇 Payment success received eventId=${event.eventId} orderId=${event.orderId} paymentIntentId=${event.paymentIntentId} amount=${event.amount}`
    )

    const result = await this.orderRepository.markPaid(event.orderId, event.amount)
    const message = `orderId=${event.orderId} paymentIntentId=${event.paymentIntentId}`

    if (result === 'paid') {
      this.logger.log(`✅ Order marked paid ${message}`)
    } else {
      this.logger.log(`♻️ Payment success already applied ${message}`)
    }
  }
}
