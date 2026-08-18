import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common'
import { connect, type AmqpConnectionManager, type ChannelWrapper } from 'amqp-connection-manager'
import type { ConfirmChannel, ConsumeMessage } from 'amqplib'
import {
  ORDER_PAYMENT_SUCCEEDED_QUEUE,
  PAYMENT_SUCCEEDED_ROUTING_KEY,
  parsePaymentSucceededEvent,
  type PaymentSucceededEvent
} from './payment-succeeded.event.js'
import type { RabbitMqOptions } from './rabbitmq.module.js'

export const RABBITMQ_OPTIONS = Symbol('RABBITMQ_OPTIONS')

const EVENTS_EXCHANGE = 'micro_food.events'
const RETRY_EXCHANGE = 'micro_food.retry'
const DEAD_EXCHANGE = 'micro_food.dead'
const RETRY_QUEUE = `${ORDER_PAYMENT_SUCCEEDED_QUEUE}.retry`
const DEAD_QUEUE = `${ORDER_PAYMENT_SUCCEEDED_QUEUE}.dead`
const MAX_RETRIES = 3
const RETRY_DELAY_MS = 5_000

@Injectable()
export class RabbitMqService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(RabbitMqService.name)
  private readonly connection?: AmqpConnectionManager
  private readonly publisher?: ChannelWrapper
  private consumer?: ChannelWrapper

  constructor(@Inject(RABBITMQ_OPTIONS) private readonly options: RabbitMqOptions) {
    if (!options.url.trim()) throw new Error('RabbitMQ URL is required')
    if (!options.serviceName.trim()) throw new Error('RabbitMQ service name is required')
    if (options.enabled === false) return

    this.connection = connect([options.url])
    this.connection.on('connect', () => this.logger.log('🐇 RabbitMQ connection established'))
    this.connection.on('disconnect', () => this.logger.warn('⚠️ RabbitMQ disconnected'))
    this.publisher = this.connection.createChannel({
      name: `${options.serviceName}-publisher`,
      setup: setupTopology
    })
  }

  async onModuleInit(): Promise<void> {
    await this.publisher?.waitForConnect()
  }

  async publishPaymentSucceeded(event: PaymentSucceededEvent): Promise<void> {
    if (!this.publisher) return

    const message = Buffer.from(JSON.stringify(parsePaymentSucceededEvent(event)))
    await this.publisher.publish(EVENTS_EXCHANGE, PAYMENT_SUCCEEDED_ROUTING_KEY, message, {
      contentType: 'application/json',
      deliveryMode: 2,
      messageId: event.eventId,
      type: PAYMENT_SUCCEEDED_ROUTING_KEY
    })
  }

  async consumePaymentSucceeded(handler: (event: PaymentSucceededEvent) => Promise<void>): Promise<void> {
    if (!this.connection) return

    this.consumer = this.connection.createChannel({
      name: `${this.options.serviceName}-payment-succeeded-consumer`,
      setup: async (channel: ConfirmChannel) => {
        await setupTopology(channel)
        await channel.prefetch(10)
        await channel.consume(
          ORDER_PAYMENT_SUCCEEDED_QUEUE,
          (message) => void this.handleMessage(channel, message, handler),
          { noAck: false }
        )
      }
    })
    await this.consumer.waitForConnect()
  }

  async onApplicationShutdown(): Promise<void> {
    await this.consumer?.close()
    await this.publisher?.close()
    await this.connection?.close()
  }

  private async handleMessage(
    channel: ConfirmChannel,
    message: ConsumeMessage | null,
    handler: (event: PaymentSucceededEvent) => Promise<void>
  ): Promise<void> {
    if (!message) return

    try {
      const event = parsePaymentSucceededEvent(JSON.parse(message.content.toString('utf8')) as unknown)
      await handler(event)
      channel.ack(message)
    } catch (error: unknown) {
      await this.retryOrDeadLetter(channel, message, error)
    }
  }

  private async retryOrDeadLetter(channel: ConfirmChannel, message: ConsumeMessage, error: unknown): Promise<void> {
    const retryCount = readRetryCount(message) + 1
    const exchange = retryCount > MAX_RETRIES ? DEAD_EXCHANGE : RETRY_EXCHANGE

    try {
      if (!this.publisher) throw new Error('RabbitMQ publisher is unavailable')
      await this.publisher.publish(exchange, PAYMENT_SUCCEEDED_ROUTING_KEY, message.content, {
        contentType: 'application/json',
        deliveryMode: 2,
        headers: { ...message.properties.headers, 'x-retry-count': retryCount }
      })
      channel.ack(message)
      this.logger.warn(
        `${retryCount > MAX_RETRIES ? '☠️' : '🔁'} payment.succeeded ${retryCount > MAX_RETRIES ? 'dead-lettered' : `retry ${retryCount} scheduled`}: ${errorMessage(error)}`
      )
    } catch (publishError: unknown) {
      channel.nack(message, false, true)
      this.logger.error(`❌ Could not route failed message: ${errorMessage(publishError)}`)
    }
  }
}

async function setupTopology(channel: ConfirmChannel): Promise<void> {
  await channel.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true })
  await channel.assertExchange(RETRY_EXCHANGE, 'topic', { durable: true })
  await channel.assertExchange(DEAD_EXCHANGE, 'topic', { durable: true })
  await channel.assertQueue(ORDER_PAYMENT_SUCCEEDED_QUEUE, { durable: true })
  await channel.bindQueue(ORDER_PAYMENT_SUCCEEDED_QUEUE, EVENTS_EXCHANGE, PAYMENT_SUCCEEDED_ROUTING_KEY)
  await channel.assertQueue(RETRY_QUEUE, {
    durable: true,
    arguments: {
      'x-message-ttl': RETRY_DELAY_MS,
      'x-dead-letter-exchange': EVENTS_EXCHANGE,
      'x-dead-letter-routing-key': PAYMENT_SUCCEEDED_ROUTING_KEY
    }
  })
  await channel.bindQueue(RETRY_QUEUE, RETRY_EXCHANGE, PAYMENT_SUCCEEDED_ROUTING_KEY)
  await channel.assertQueue(DEAD_QUEUE, { durable: true })
  await channel.bindQueue(DEAD_QUEUE, DEAD_EXCHANGE, PAYMENT_SUCCEEDED_ROUTING_KEY)
}

function readRetryCount(message: ConsumeMessage): number {
  const value: unknown = message.properties.headers?.['x-retry-count']
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : 0
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown message-processing error'
}
