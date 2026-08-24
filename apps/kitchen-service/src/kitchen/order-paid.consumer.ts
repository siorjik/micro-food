import { Injectable, Logger, type OnModuleInit } from '@nestjs/common'
import { ORDER_PAID_ROUTING_KEY, RabbitMqConsumer, parseOrderPaidEvent, type OrderPaidEvent } from '@food/messaging'
import { KitchenTicketRepository } from '../repositories/kitchen-ticket.repository'
import { KitchenSimulationQueue } from './kitchen-simulation.queue'

const KITCHEN_ORDER_PAID_QUEUE = 'kitchen.order-paid.v1'

@Injectable()
export class OrderPaidConsumer implements OnModuleInit {
  private readonly logger = new Logger(OrderPaidConsumer.name)

  constructor(
    private readonly rabbitMq: RabbitMqConsumer,
    private readonly tickets: KitchenTicketRepository,
    private readonly simulation: KitchenSimulationQueue
  ) {}

  async onModuleInit(): Promise<void> {
    await this.rabbitMq.subscribe(
      {
        name: 'order-paid',
        queue: KITCHEN_ORDER_PAID_QUEUE,
        routingKey: ORDER_PAID_ROUTING_KEY,
        parse: parseOrderPaidEvent,
        maxRetries: 3,
        retryDelayMs: 5_000
      },
      (event) => this.createTicket(event)
    )
  }

  private async createTicket(event: OrderPaidEvent): Promise<void> {
    this.logger.log({
      event: 'kitchen.order_paid.received',
      message: `📥 Order paid received eventId=${event.eventId} orderId=${event.orderId}`,
      eventId: event.eventId,
      orderId: event.orderId
    })
    const { ticket, created } = await this.tickets.createQueued(event.orderId)
    this.logger.log({
      event: created ? 'kitchen.ticket.queued' : 'kitchen.ticket.already_queued',
      message: `${created ? '🎫 Kitchen ticket queued' : '♻️ Kitchen ticket already queued'} eventId=${event.eventId} orderId=${event.orderId} ticketId=${ticket.id}`,
      eventId: event.eventId,
      orderId: event.orderId,
      ticketId: ticket.id,
      ticketStatus: ticket.status
    })
    await this.simulation.scheduleStart(ticket.id)
  }
}
