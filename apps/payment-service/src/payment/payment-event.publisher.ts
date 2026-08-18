import { Injectable } from '@nestjs/common'
import {
  PAYMENT_SUCCEEDED_ROUTING_KEY,
  RabbitMqPublisher,
  parsePaymentSucceededEvent,
  type PaymentSucceededEvent
} from '@food/messaging'

@Injectable()
export class PaymentEventPublisher {
  constructor(private readonly rabbitMq: RabbitMqPublisher) {}

  publishSucceeded(event: PaymentSucceededEvent): Promise<void> {
    const validatedEvent = parsePaymentSucceededEvent(event)
    return this.rabbitMq.publishEvent(PAYMENT_SUCCEEDED_ROUTING_KEY, validatedEvent, {
      messageId: validatedEvent.eventId
    })
  }
}
