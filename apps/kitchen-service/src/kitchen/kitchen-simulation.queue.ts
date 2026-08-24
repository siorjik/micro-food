import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common'
import { type Job, Queue, Worker, type RedisOptions } from 'bullmq'
import { errorStack } from '@food/observability'
import { KitchenTicketStatus } from '../db/schema'
import { KitchenTicketRepository } from '../repositories/kitchen-ticket.repository'

const KITCHEN_QUEUE_NAME = 'kitchen-preparation'
const START_TICKET_JOB = 'start-ticket'
const READY_TICKET_JOB = 'ready-ticket'
const DEFAULT_QUEUE_DELAY_MS = 5_000
const DEFAULT_PREPARATION_DELAY_MS = 15_000
const DEFAULT_ATTEMPTS = 3

interface KitchenJobData {
  ticketId: string
}

@Injectable()
export class KitchenSimulationQueue implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(KitchenSimulationQueue.name)
  private readonly enabled = process.env.NODE_ENV !== 'test'
  private readonly queueDelayMs = readPositiveInteger('KITCHEN_QUEUE_DELAY_MS', DEFAULT_QUEUE_DELAY_MS)
  private readonly preparationDelayMs = readPositiveInteger(
    'KITCHEN_PREPARATION_DELAY_MS',
    DEFAULT_PREPARATION_DELAY_MS
  )
  private queue?: Queue<KitchenJobData>
  private worker?: Worker<KitchenJobData>

  constructor(private readonly tickets: KitchenTicketRepository) {}

  async onModuleInit(): Promise<void> {
    if (!this.enabled) return

    const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379'
    this.queue = new Queue<KitchenJobData>(KITCHEN_QUEUE_NAME, {
      connection: redisOptions(redisUrl, 1),
      defaultJobOptions: {
        attempts: DEFAULT_ATTEMPTS,
        backoff: { type: 'exponential', delay: 1_000 },
        removeOnComplete: { age: 3_600, count: 1_000 },
        removeOnFail: { age: 604_800, count: 1_000 }
      }
    })
    this.worker = new Worker<KitchenJobData>(KITCHEN_QUEUE_NAME, (job) => this.process(job), {
      connection: redisOptions(redisUrl, null),
      concurrency: 10
    })

    this.worker.on('active', (job) => {
      this.logger.log({
        event: 'kitchen.job.active',
        message: `⚙️ Kitchen job active jobId=${job.id} job=${job.name} ticketId=${job.data.ticketId} attempt=${job.attemptsMade + 1}`,
        jobId: job.id,
        jobName: job.name,
        ticketId: job.data.ticketId,
        attempt: job.attemptsMade + 1
      })
    })
    this.worker.on('completed', (job) => {
      this.logger.log({
        event: 'kitchen.job.completed',
        message: `🏁 Kitchen job completed jobId=${job.id} job=${job.name} ticketId=${job.data.ticketId}`,
        jobId: job.id,
        jobName: job.name,
        ticketId: job.data.ticketId
      })
    })
    this.worker.on('failed', (job, error) => {
      const attempts = job?.opts.attempts ?? DEFAULT_ATTEMPTS
      this.logger.error(
        {
          event: 'kitchen.job.failed',
          message: `❌ Kitchen job failed jobId=${job?.id ?? 'unknown'} job=${job?.name ?? 'unknown'} ticketId=${job?.data.ticketId ?? 'unknown'} attempt=${job?.attemptsMade ?? 0}/${attempts}: ${error.message}`,
          jobId: job?.id ?? 'unknown',
          jobName: job?.name ?? 'unknown',
          ticketId: job?.data.ticketId ?? 'unknown',
          attempt: job?.attemptsMade ?? 0,
          maxAttempts: attempts,
          errorMessage: error.message
        },
        errorStack(error)
      )
      if (job && job.attemptsMade < attempts) {
        this.logger.warn({
          event: 'kitchen.job.retry_pending',
          message: `🔁 Kitchen job retry pending jobId=${job.id} job=${job.name} ticketId=${job.data.ticketId} nextAttempt=${job.attemptsMade + 1}/${attempts}`,
          jobId: job.id,
          jobName: job.name,
          ticketId: job.data.ticketId,
          nextAttempt: job.attemptsMade + 1,
          maxAttempts: attempts
        })
      }
      if (job && job.attemptsMade >= (job.opts.attempts ?? DEFAULT_ATTEMPTS)) {
        void this.tickets
          .markFailed(job.data.ticketId)
          .then((changed) => {
            if (changed) {
              this.logger.warn({
                event: 'kitchen.ticket.failed',
                message: `💥 Kitchen ticket status=${KitchenTicketStatus.Failed} ticketId=${job.data.ticketId}`,
                ticketId: job.data.ticketId,
                ticketStatus: KitchenTicketStatus.Failed
              })
            }
          })
          .catch((failure: unknown) => {
            this.logger.error(
              {
                event: 'kitchen.ticket.failure_transition_failed',
                message: `❌ Could not mark kitchen ticket failed ticketId=${job.data.ticketId}: ${errorMessage(failure)}`,
                ticketId: job.data.ticketId,
                ticketStatus: KitchenTicketStatus.Failed,
                errorMessage: errorMessage(failure)
              },
              errorStack(failure)
            )
          })
      }
    })
    this.worker.on('stalled', (jobId) =>
      this.logger.warn({
        event: 'kitchen.job.stalled',
        message: `⚠️ Kitchen job stalled jobId=${jobId}`,
        jobId
      })
    )
    this.worker.on('error', (error) =>
      this.logger.error(
        {
          event: 'kitchen.worker.error',
          message: `❌ Kitchen worker error: ${error.message}`,
          errorMessage: error.message
        },
        errorStack(error)
      )
    )

    await Promise.all([this.queue.waitUntilReady(), this.worker.waitUntilReady()])
    this.logger.log(
      `👩‍🍳 Kitchen simulation ready queueDelayMs=${this.queueDelayMs} preparationDelayMs=${this.preparationDelayMs}`
    )
  }

  async scheduleStart(ticketId: string): Promise<void> {
    if (!this.enabled) return
    const job = await this.getQueue().add(
      START_TICKET_JOB,
      { ticketId },
      {
        delay: this.queueDelayMs,
        jobId: `ticket-${ticketId}-start`
      }
    )
    this.logger.log({
      event: 'kitchen.ticket.transition_scheduled',
      message: `⏳ Kitchen ticket scheduled status=${KitchenTicketStatus.Queued} next=${KitchenTicketStatus.Preparing} ticketId=${ticketId} jobId=${job.id} delayMs=${this.queueDelayMs}`,
      ticketId,
      jobId: job.id,
      ticketStatus: KitchenTicketStatus.Queued,
      nextTicketStatus: KitchenTicketStatus.Preparing,
      delayMs: this.queueDelayMs
    })
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close()
    await this.queue?.close()
    if (this.enabled) this.logger.log('🛑 Kitchen simulation stopped')
  }

  private async process(job: Job<KitchenJobData>): Promise<void> {
    if (job.name === START_TICKET_JOB) {
      await this.tickets.start(job.data.ticketId)
      this.logger.log({
        event: 'kitchen.ticket.preparing',
        message: `🔥 Kitchen ticket status=${KitchenTicketStatus.Preparing} ticketId=${job.data.ticketId}`,
        ticketId: job.data.ticketId,
        ticketStatus: KitchenTicketStatus.Preparing
      })
      const readyJob = await this.getQueue().add(
        READY_TICKET_JOB,
        { ticketId: job.data.ticketId },
        {
          delay: this.preparationDelayMs,
          jobId: `ticket-${job.data.ticketId}-ready`
        }
      )
      this.logger.log({
        event: 'kitchen.ticket.transition_scheduled',
        message: `⏲️ Kitchen ticket scheduled status=${KitchenTicketStatus.Preparing} next=${KitchenTicketStatus.Ready} ticketId=${job.data.ticketId} jobId=${readyJob.id} delayMs=${this.preparationDelayMs}`,
        ticketId: job.data.ticketId,
        jobId: readyJob.id,
        ticketStatus: KitchenTicketStatus.Preparing,
        nextTicketStatus: KitchenTicketStatus.Ready,
        delayMs: this.preparationDelayMs
      })
      return
    }

    if (job.name === READY_TICKET_JOB) {
      await this.tickets.markReady(job.data.ticketId)
      this.logger.log({
        event: 'kitchen.ticket.ready',
        message: `🍽️ Kitchen ticket status=${KitchenTicketStatus.Ready} ticketId=${job.data.ticketId}`,
        ticketId: job.data.ticketId,
        ticketStatus: KitchenTicketStatus.Ready
      })
      return
    }

    throw new Error(`Unknown kitchen simulation job: ${job.name}`)
  }

  private getQueue(): Queue<KitchenJobData> {
    if (!this.queue) throw new Error('Kitchen simulation queue is not ready')
    return this.queue
  }
}

function redisOptions(url: string, maxRetriesPerRequest: number | null): RedisOptions {
  const parsed = new URL(url)
  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    throw new Error('REDIS_URL must use redis:// or rediss://')
  }

  const database = parsed.pathname.slice(1)
  if (database && !/^\d+$/.test(database)) throw new Error('REDIS_URL database must be a non-negative integer')

  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: database ? Number(database) : 0,
    tls: parsed.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest
  }
}

function readPositiveInteger(name: string, defaultValue: number): number {
  const raw = process.env[name]
  if (raw === undefined) return defaultValue
  if (!/^\d+$/.test(raw)) throw new Error(`${name} must be a positive integer`)

  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`)
  return value
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error'
}
