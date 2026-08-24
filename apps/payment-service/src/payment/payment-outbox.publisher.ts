import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PAYMENT_SUCCEEDED_ROUTING_KEY, RabbitMqPublisher } from '@food/messaging'
import { errorStack } from '@food/observability'
import { PaymentRepository } from '../repositories/payment.repository'

const RECOVERY_POLL_INTERVAL_MS = 10_000
const DAY_MS = 24 * 60 * 60 * 1_000
const DEFAULT_RETENTION_DAYS = 30
const DEFAULT_CLEANUP_INTERVAL_HOURS = 24

@Injectable()
export class PaymentOutboxPublisher implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(PaymentOutboxPublisher.name)
  private stopped = false
  private running = false
  private wakeRequested = false
  private timer?: NodeJS.Timeout
  private readonly retentionMs: number
  private readonly cleanupIntervalMs: number
  private nextCleanupAt = Date.now()

  constructor(
    private readonly repository: PaymentRepository,
    private readonly rabbitMq: RabbitMqPublisher,
    configService: ConfigService
  ) {
    this.retentionMs = positiveInteger(configService, 'PAYMENT_EVENT_RETENTION_DAYS', DEFAULT_RETENTION_DAYS) * DAY_MS
    this.cleanupIntervalMs =
      positiveInteger(configService, 'PAYMENT_CLEANUP_INTERVAL_HOURS', DEFAULT_CLEANUP_INTERVAL_HOURS) * 60 * 60 * 1_000
  }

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
    } finally {
      this.running = false
      const cleanupDelay = Math.max(0, this.nextCleanupAt - Date.now())
      const delay = this.wakeRequested ? 0 : Math.min(RECOVERY_POLL_INTERVAL_MS, cleanupDelay)
      this.wakeRequested = false
      this.schedule(delay)
    }
  }

  private async flush(): Promise<void> {
    try {
      await this.repository.publishPendingEvents(async (record) => {
        await this.rabbitMq.publishEvent(record.routingKey, record.payload, {
          mandatory: record.routingKey === PAYMENT_SUCCEEDED_ROUTING_KEY,
          messageId: record.messageId
        })
        this.logger.log({
          event: 'payment.outbox.published',
          message: `🐇 Payment event published eventId=${record.messageId} type=${record.routingKey}`,
          eventId: record.messageId,
          eventType: record.routingKey
        })
      })
    } catch (error: unknown) {
      this.logger.warn({
        event: 'payment.outbox.flush_deferred',
        message: `🔁 Payment outbox flush deferred: ${errorMessage(error)}`,
        errorMessage: errorMessage(error)
      })
    }

    if (Date.now() >= this.nextCleanupAt) {
      try {
        await this.cleanup()
      } catch (error: unknown) {
        this.logger.error(
          {
            event: 'payment.event_history.cleanup_failed',
            message: `❌ Payment event cleanup failed: ${errorMessage(error)}`,
            errorMessage: errorMessage(error)
          },
          errorStack(error)
        )
      }
    }
  }

  private async cleanup(): Promise<void> {
    const before = new Date(Date.now() - this.retentionMs)
    const deleted = await this.repository.cleanupProcessedRecords(before)
    this.nextCleanupAt = Date.now() + (deleted.hasMore ? 1_000 : this.cleanupIntervalMs)

    if (deleted.webhookEvents > 0 || deleted.outboxMessages > 0) {
      this.logger.log({
        event: 'payment.event_history.cleaned',
        message: `🧹 Payment event history cleaned webhookEvents=${deleted.webhookEvents} outboxMessages=${deleted.outboxMessages}`,
        webhookEventCount: deleted.webhookEvents,
        outboxMessageCount: deleted.outboxMessages
      })
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown outbox error'
}

function positiveInteger(configService: ConfigService, name: string, fallback: number): number {
  const value = configService.get<string>(name)
  const parsed = value === undefined ? fallback : Number(value)

  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`)
  }

  return parsed
}
