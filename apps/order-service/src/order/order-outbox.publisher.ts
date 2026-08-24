import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common'
import { RabbitMqPublisher } from '@food/messaging'
import { randomUUID } from 'node:crypto'
import { OrderOutboxRepository } from '../repositories/order-outbox.repository'

const RECOVERY_POLL_INTERVAL_MS = 10_000

@Injectable()
export class OrderOutboxPublisher implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(OrderOutboxPublisher.name)
  private readonly workerId = `order-service:${randomUUID()}`
  private stopped = false
  private running = false
  private wakeRequested = false
  private timer?: NodeJS.Timeout

  constructor(
    private readonly repository: OrderOutboxRepository,
    private readonly rabbitMq: RabbitMqPublisher
  ) {}

  onModuleInit(): void {
    this.wake()
  }

  onApplicationShutdown(): void {
    this.stopped = true
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
  }

  wake(): void {
    if (this.stopped) return
    if (this.running) {
      this.wakeRequested = true
      return
    }

    if (this.timer) clearTimeout(this.timer)
    this.schedule(0)
  }

  async flush(limit?: number): Promise<number> {
    const records = await this.repository.claimPending(this.workerId, limit)
    let published = 0

    for (const record of records) {
      try {
        await this.rabbitMq.publishEvent(record.routingKey, record.payload, {
          mandatory: true,
          messageId: record.messageId,
          timeoutMs: 20_000
        })
      } catch (error: unknown) {
        const recorded = await this.repository.recordFailure(record.id, this.workerId, error)
        if (!recorded) {
          this.logger.warn({
            event: 'order.outbox.lease_lost',
            message: `⚠️ Order outbox lease lost after publication failure eventId=${record.messageId}`,
            eventId: record.messageId,
            eventType: record.routingKey,
            publicationOutcome: 'failed'
          })
          continue
        }
        this.logger.warn({
          event: 'order.outbox.publication_failed',
          message: `🔁 Order outbox publication failed eventId=${record.messageId}: ${errorMessage(error)}`,
          eventId: record.messageId,
          eventType: record.routingKey,
          errorMessage: errorMessage(error)
        })
        continue
      }

      const recorded = await this.repository.markPublished(record.id, this.workerId)
      if (!recorded) {
        this.logger.warn({
          event: 'order.outbox.lease_lost',
          message: `⚠️ Order outbox lease lost after publication eventId=${record.messageId}`,
          eventId: record.messageId,
          eventType: record.routingKey,
          publicationOutcome: 'published'
        })
        continue
      }

      published += 1
      this.logger.log({
        event: 'order.outbox.published',
        message: `🐇 Order event published eventId=${record.messageId} type=${record.routingKey}`,
        eventId: record.messageId,
        eventType: record.routingKey
      })
    }

    return published
  }

  private schedule(delay: number): void {
    if (this.stopped) return
    this.timer = setTimeout(() => void this.run(), delay)
    this.timer.unref()
  }

  private async run(): Promise<void> {
    this.timer = undefined
    if (this.stopped || this.running) return
    this.running = true

    try {
      await this.flush()
    } catch (error: unknown) {
      this.logger.warn({
        event: 'order.outbox.flush_deferred',
        message: `🔁 Order outbox flush deferred: ${errorMessage(error)}`,
        errorMessage: errorMessage(error)
      })
    } finally {
      this.running = false
      const delay = this.wakeRequested ? 0 : RECOVERY_POLL_INTERVAL_MS
      this.wakeRequested = false
      this.schedule(delay)
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown outbox publication error'
}
