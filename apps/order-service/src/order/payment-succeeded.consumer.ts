import { Injectable, Logger, type OnModuleInit } from '@nestjs/common'
import {
  PAYMENT_SUCCEEDED_ROUTING_KEY,
  RabbitMqConsumer,
  parsePaymentSucceededEvent,
  type PaymentSucceededEvent
} from '@food/messaging'
import { OrderRepository } from '../repositories/order.repository'
import { OrderOutboxPublisher } from './order-outbox.publisher'

const ORDER_PAYMENT_SUCCEEDED_QUEUE = 'order.payment-succeeded.v1'

@Injectable()
export class PaymentSucceededConsumer implements OnModuleInit {
  private readonly logger = new Logger(PaymentSucceededConsumer.name)

  constructor(
    private readonly rabbitMq: RabbitMqConsumer,
    private readonly orderRepository: OrderRepository,
    private readonly outboxPublisher: OrderOutboxPublisher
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
    this.logger.log({
      event: 'order.payment_succeeded.received',
      message: `🐇 Payment success received eventId=${event.eventId} orderId=${event.orderId} paymentIntentId=${event.paymentIntentId} amount=${event.amount}`,
      eventId: event.eventId,
      orderId: event.orderId,
      paymentIntentId: event.paymentIntentId,
      amount: event.amount
    })

    const result = await this.orderRepository.markPaidAndEnqueue(event.orderId, event.amount, event.occurredAt)
    this.outboxPublisher.wake()
    const message = `orderId=${event.orderId} paymentIntentId=${event.paymentIntentId}`

    if (result === 'paid') {
      this.logger.log({
        event: 'order.paid',
        message: `✅ Order marked paid ${message}`,
        orderId: event.orderId,
        paymentIntentId: event.paymentIntentId,
        orderStatus: 'paid'
      })
    } else {
      this.logger.log({
        event: 'order.payment_succeeded.already_applied',
        message: `♻️ Payment success already applied ${message}`,
        orderId: event.orderId,
        paymentIntentId: event.paymentIntentId,
        orderStatus: 'paid'
      })
    }
  }
}
