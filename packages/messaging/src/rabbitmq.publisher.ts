import { Injectable, type OnModuleInit } from '@nestjs/common'
import type { ChannelWrapper, Options } from 'amqp-connection-manager'
import type { ConfirmChannel } from 'amqplib'
import { DEAD_EXCHANGE, EVENTS_EXCHANGE, RETRY_EXCHANGE } from './rabbitmq.constants.js'
import { RabbitMqConnection } from './rabbitmq.connection.js'

export interface PublishEventOptions {
  messageId: string
}

@Injectable()
export class RabbitMqPublisher implements OnModuleInit {
  private readonly channel?: ChannelWrapper

  constructor(connection: RabbitMqConnection) {
    this.channel = connection.createChannel('publisher', { setup: assertExchanges })
  }

  async onModuleInit(): Promise<void> {
    await this.channel?.waitForConnect()
  }

  publishEvent(routingKey: string, event: unknown, options: PublishEventOptions): Promise<void> {
    return this.publish(EVENTS_EXCHANGE, routingKey, Buffer.from(JSON.stringify(event)), {
      contentType: 'application/json',
      deliveryMode: 2,
      messageId: options.messageId,
      type: routingKey
    })
  }

  async publish(exchange: string, routingKey: string, content: Buffer, options: Options.Publish): Promise<void> {
    if (!this.channel) return
    await this.channel.publish(exchange, routingKey, content, options)
  }
}

export async function assertExchanges(channel: ConfirmChannel): Promise<void> {
  await channel.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true })
  await channel.assertExchange(RETRY_EXCHANGE, 'topic', { durable: true })
  await channel.assertExchange(DEAD_EXCHANGE, 'topic', { durable: true })
}
