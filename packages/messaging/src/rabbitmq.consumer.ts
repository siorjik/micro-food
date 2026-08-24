import { Injectable, Logger } from '@nestjs/common'
import type { ConfirmChannel, ConsumeMessage } from 'amqplib'
import { DEAD_EXCHANGE, EVENTS_EXCHANGE, RETRY_EXCHANGE } from './rabbitmq.constants.js'
import { RabbitMqConnection } from './rabbitmq.connection.js'
import { RabbitMqPublisher, assertExchanges } from './rabbitmq.publisher.js'

const DEFAULT_MAX_RETRIES = 3
const DEFAULT_RETRY_DELAY_MS = 5_000

export interface RabbitMqSubscription<T> {
  name: string
  queue: string
  routingKey: string
  parse: (value: unknown) => T
  maxRetries?: number
  retryDelayMs?: number
}

@Injectable()
export class RabbitMqConsumer {
  private readonly logger = new Logger(RabbitMqConsumer.name)

  constructor(
    private readonly connection: RabbitMqConnection,
    private readonly publisher: RabbitMqPublisher
  ) {}

  async subscribe<T>(subscription: RabbitMqSubscription<T>, handler: (event: T) => Promise<void>): Promise<void> {
    validateSubscription(subscription)

    const channel = this.connection.createChannel(`${subscription.name}-consumer`, {
      setup: (confirmChannel: ConfirmChannel) => this.setup(confirmChannel, subscription, handler)
    })

    if (!channel) return
    await channel.waitForConnect()
    this.logger.log({
      event: 'messaging.subscription.ready',
      message: `🐇 RabbitMQ subscription ready queue=${subscription.queue} routingKey=${subscription.routingKey}`,
      queue: subscription.queue,
      routingKey: subscription.routingKey
    })
  }

  private async setup<T>(
    channel: ConfirmChannel,
    subscription: RabbitMqSubscription<T>,
    handler: (event: T) => Promise<void>
  ): Promise<void> {
    const retryQueue = `${subscription.queue}.retry`
    const deadQueue = `${subscription.queue}.dead`
    const retryDelayMs = subscription.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS

    await assertExchanges(channel)
    await channel.assertQueue(subscription.queue, { durable: true })
    await channel.bindQueue(subscription.queue, EVENTS_EXCHANGE, subscription.routingKey)
    await channel.assertQueue(retryQueue, {
      durable: true,
      arguments: {
        'x-message-ttl': retryDelayMs,
        'x-dead-letter-exchange': EVENTS_EXCHANGE,
        'x-dead-letter-routing-key': subscription.routingKey
      }
    })
    await channel.bindQueue(retryQueue, RETRY_EXCHANGE, subscription.routingKey)
    await channel.assertQueue(deadQueue, { durable: true })
    await channel.bindQueue(deadQueue, DEAD_EXCHANGE, subscription.routingKey)
    await channel.prefetch(10)
    await channel.consume(
      subscription.queue,
      (message) => void this.handleMessage(channel, message, subscription, handler),
      { noAck: false }
    )
  }

  private async handleMessage<T>(
    channel: ConfirmChannel,
    message: ConsumeMessage | null,
    subscription: RabbitMqSubscription<T>,
    handler: (event: T) => Promise<void>
  ): Promise<void> {
    if (!message) return

    try {
      const event = subscription.parse(JSON.parse(message.content.toString('utf8')) as unknown)
      await handler(event)
      channel.ack(message)
    } catch (error: unknown) {
      await this.retryOrDeadLetter(channel, message, subscription, error)
    }
  }

  private async retryOrDeadLetter<T>(
    channel: ConfirmChannel,
    message: ConsumeMessage,
    subscription: RabbitMqSubscription<T>,
    error: unknown
  ): Promise<void> {
    const retryCount = readRetryCount(message) + 1
    const maxRetries = subscription.maxRetries ?? DEFAULT_MAX_RETRIES
    const deadLettered = retryCount > maxRetries
    const exchange = deadLettered ? DEAD_EXCHANGE : RETRY_EXCHANGE

    try {
      await this.publisher.publish(exchange, subscription.routingKey, message.content, {
        ...message.properties,
        contentType: 'application/json',
        deliveryMode: 2,
        headers: { ...message.properties.headers, 'x-retry-count': retryCount }
      })
      channel.ack(message)
      this.logger.warn({
        event: deadLettered ? 'messaging.delivery.dead_lettered' : 'messaging.delivery.retry_scheduled',
        message: `${deadLettered ? '☠️' : '🔁'} ${subscription.routingKey} ${deadLettered ? 'dead-lettered' : `retry ${retryCount} scheduled`}: ${errorMessage(error)}`,
        queue: subscription.queue,
        routingKey: subscription.routingKey,
        retryCount,
        maxRetries,
        errorMessage: errorMessage(error)
      })
    } catch (publishError: unknown) {
      channel.nack(message, false, true)
      this.logger.error(
        {
          event: 'messaging.delivery.route_failed',
          message: `❌ Could not route failed ${subscription.routingKey} message: ${errorMessage(publishError)}`,
          queue: subscription.queue,
          routingKey: subscription.routingKey,
          retryCount,
          maxRetries,
          errorMessage: errorMessage(publishError)
        },
        errorStack(publishError)
      )
    }
  }
}

function validateSubscription<T>(subscription: RabbitMqSubscription<T>): void {
  if (!subscription.name.trim()) throw new Error('RabbitMQ subscription name is required')
  if (!subscription.queue.trim()) throw new Error('RabbitMQ subscription queue is required')
  if (!subscription.routingKey.trim()) throw new Error('RabbitMQ subscription routing key is required')
  if (
    subscription.maxRetries !== undefined &&
    (!Number.isSafeInteger(subscription.maxRetries) || subscription.maxRetries < 0)
  ) {
    throw new Error('RabbitMQ maxRetries must be a non-negative integer')
  }
  if (
    subscription.retryDelayMs !== undefined &&
    (!Number.isSafeInteger(subscription.retryDelayMs) || subscription.retryDelayMs <= 0)
  ) {
    throw new Error('RabbitMQ retryDelayMs must be a positive integer')
  }
}

function readRetryCount(message: ConsumeMessage): number {
  const value: unknown = message.properties.headers?.['x-retry-count']
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : 0
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown message-processing error'
}

function errorStack(error: unknown): string {
  if (!(error instanceof Error)) return 'Unknown error'
  return error.stack ?? `${error.name}: ${error.message}`
}
