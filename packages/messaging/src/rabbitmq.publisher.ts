import { Injectable, type OnModuleInit } from '@nestjs/common'
import type { ChannelWrapper, Options } from 'amqp-connection-manager'
import type { ConfirmChannel, Message } from 'amqplib'
import { DEAD_EXCHANGE, EVENTS_EXCHANGE, RETRY_EXCHANGE } from './rabbitmq.constants.js'
import { RabbitMqConnection } from './rabbitmq.connection.js'

export interface PublishEventOptions {
  messageId: string
  mandatory?: boolean
  timeoutMs?: number
}

@Injectable()
export class RabbitMqPublisher implements OnModuleInit {
  private readonly channel?: ChannelWrapper
  private readonly mandatoryMessageIds = new Set<string>()
  private readonly returnedMessages = new Map<string, Error>()

  constructor(connection: RabbitMqConnection) {
    this.channel = connection.createChannel('publisher', {
      setup: async (channel: ConfirmChannel) => {
        channel.on('return', (message: Message) => this.handleReturnedMessage(message))
        await assertExchanges(channel)
      }
    })
  }

  async onModuleInit(): Promise<void> {
    await this.channel?.waitForConnect()
  }

  async publishEvent(routingKey: string, event: unknown, options: PublishEventOptions): Promise<void> {
    if (options.mandatory) this.mandatoryMessageIds.add(options.messageId)

    try {
      await this.publish(EVENTS_EXCHANGE, routingKey, Buffer.from(JSON.stringify(event)), {
        contentType: 'application/json',
        deliveryMode: 2,
        mandatory: options.mandatory,
        messageId: options.messageId,
        timeout: options.timeoutMs,
        type: routingKey
      })

      const returned = this.returnedMessages.get(options.messageId)
      if (returned) throw returned
    } finally {
      this.mandatoryMessageIds.delete(options.messageId)
      this.returnedMessages.delete(options.messageId)
    }
  }

  async publish(exchange: string, routingKey: string, content: Buffer, options: Options.Publish): Promise<void> {
    if (!this.channel) return
    await this.channel.publish(exchange, routingKey, content, options)
  }

  private handleReturnedMessage(message: Message): void {
    const messageId: unknown = message.properties.messageId
    if (typeof messageId !== 'string' || !this.mandatoryMessageIds.has(messageId)) return

    this.returnedMessages.set(messageId, new Error(`RabbitMQ returned unroutable message ${messageId}`))
  }
}

export async function assertExchanges(channel: ConfirmChannel): Promise<void> {
  await channel.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true })
  await channel.assertExchange(RETRY_EXCHANGE, 'topic', { durable: true })
  await channel.assertExchange(DEAD_EXCHANGE, 'topic', { durable: true })
}
