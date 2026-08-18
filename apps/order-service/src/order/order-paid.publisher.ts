import { Injectable, Logger } from '@nestjs/common'
import { ORDER_PAID_ROUTING_KEY, RabbitMqPublisher, type OrderPaidEvent } from '@food/messaging'

@Injectable()
export class OrderPaidPublisher {
  private readonly logger = new Logger(OrderPaidPublisher.name)

  constructor(private readonly rabbitMq: RabbitMqPublisher) {}

  async publish(event: OrderPaidEvent): Promise<void> {
    await this.rabbitMq.publishEvent(ORDER_PAID_ROUTING_KEY, event, { messageId: event.eventId })
    this.logger.log(`🐇 Order paid published eventId=${event.eventId} orderId=${event.orderId}`)
  }
}
