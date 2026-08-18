import { Injectable, Logger, type OnModuleInit } from '@nestjs/common'
import {
  PAYMENT_SUCCEEDED_ROUTING_KEY,
  RabbitMqConsumer,
  parsePaymentSucceededEvent,
  type PaymentSucceededEvent
} from '@food/messaging'
import { OrderRepository } from '../repositories/order.repository'
import { OrderPaidPublisher } from './order-paid.publisher'

const ORDER_PAYMENT_SUCCEEDED_QUEUE = 'order.payment-succeeded.v1'

@Injectable()
export class PaymentSucceededConsumer implements OnModuleInit {
  private readonly logger = new Logger(PaymentSucceededConsumer.name)

  constructor(
    private readonly rabbitMq: RabbitMqConsumer,
    private readonly orderRepository: OrderRepository,
    private readonly orderPaidPublisher: OrderPaidPublisher
  ) {}

  async onModuleInit(): Promise<void> {
    await this.rabbitMq.subscribe(
      {
        name: 'payment-succeeded',
        queue: ORDER_PAYMENT_SUCCEEDED_QUEUE,
        routingKey: PAYMENT_SUCCEEDED_ROUTING_KEY,
        parse: parsePaymentSucceededEvent,
        maxRetries: 3,
        retryDelayMs: 5_000
      },
      (event) => this.markOrderPaid(event)
    )
  }

  private async markOrderPaid(event: PaymentSucceededEvent): Promise<void> {
    this.logger.log(
      `🐇 Payment success received eventId=${event.eventId} orderId=${event.orderId} paymentIntentId=${event.paymentIntentId} amount=${event.amount}`
    )

    const result = await this.orderRepository.markPaid(event.orderId, event.amount)
    const message = `orderId=${event.orderId} paymentIntentId=${event.paymentIntentId}`

    await this.orderPaidPublisher.publish({
      eventId: `order:${event.orderId}:paid:v1`,
      occurredAt: event.occurredAt,
      orderId: event.orderId
    })

    if (result === 'paid') {
      this.logger.log(`✅ Order marked paid ${message}`)
    } else {
      this.logger.log(`♻️ Payment success already applied ${message}`)
    }
  }
}
