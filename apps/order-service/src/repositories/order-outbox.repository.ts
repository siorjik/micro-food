import { Inject, Injectable } from '@nestjs/common'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { DATABASE_CONNECTION, type Database } from '../db'
import { orderOutbox, type OrderOutboxRecord } from '../db/schema'

const DEFAULT_CLAIM_LIMIT = 20
const DEFAULT_LEASE_MS = 30_000

@Injectable()
export class OrderOutboxRepository {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Database) {}

  async claimPending(
    workerId: string,
    limit = DEFAULT_CLAIM_LIMIT,
    leaseMs = DEFAULT_LEASE_MS
  ): Promise<OrderOutboxRecord[]> {
    validateClaim(workerId, limit, leaseMs)

    const result = await this.db.execute<OrderOutboxRecord>(sql`
      WITH candidates AS (
        SELECT ${sql.identifier('id')}
        FROM ${sql.identifier('orders')}.${sql.identifier('outbox')}
        WHERE ${sql.identifier('published_at')} IS NULL
          AND (
            ${sql.identifier('locked_until')} IS NULL
            OR ${sql.identifier('locked_until')} <= now()
          )
        ORDER BY ${sql.identifier('created_at')}, ${sql.identifier('id')}
        FOR UPDATE SKIP LOCKED
        LIMIT ${limit}
      )
      UPDATE ${sql.identifier('orders')}.${sql.identifier('outbox')} AS claimed
      SET ${sql.identifier('locked_by')} = ${workerId},
          ${sql.identifier('locked_until')} = now() + (${leaseMs} * interval '1 millisecond')
      FROM candidates
      WHERE claimed.${sql.identifier('id')} = candidates.${sql.identifier('id')}
      RETURNING
        claimed.${sql.identifier('id')} AS "id",
        claimed.${sql.identifier('routing_key')} AS "routingKey",
        claimed.${sql.identifier('message_id')} AS "messageId",
        claimed.${sql.identifier('payload')} AS "payload",
        claimed.${sql.identifier('attempts')} AS "attempts",
        claimed.${sql.identifier('last_error')} AS "lastError",
        claimed.${sql.identifier('locked_by')} AS "lockedBy",
        claimed.${sql.identifier('locked_until')} AS "lockedUntil",
        claimed.${sql.identifier('created_at')} AS "createdAt",
        claimed.${sql.identifier('published_at')} AS "publishedAt"
    `)

    return result.rows
  }

  async markPublished(id: string, workerId: string): Promise<boolean> {
    const [published] = await this.db
      .update(orderOutbox)
      .set({
        publishedAt: sql`now()`,
        lastError: null,
        lockedBy: null,
        lockedUntil: null
      })
      .where(and(eq(orderOutbox.id, id), eq(orderOutbox.lockedBy, workerId), isNull(orderOutbox.publishedAt)))
      .returning({ id: orderOutbox.id })

    return published !== undefined
  }

  async recordFailure(id: string, workerId: string, error: unknown): Promise<boolean> {
    const [released] = await this.db
      .update(orderOutbox)
      .set({
        attempts: sql`${orderOutbox.attempts} + 1`,
        lastError: errorMessage(error).slice(0, 500),
        lockedBy: null,
        lockedUntil: null
      })
      .where(and(eq(orderOutbox.id, id), eq(orderOutbox.lockedBy, workerId), isNull(orderOutbox.publishedAt)))
      .returning({ id: orderOutbox.id })

    return released !== undefined
  }
}

function validateClaim(workerId: string, limit: number, leaseMs: number): void {
  if (!workerId.trim() || workerId.length > 255) throw new Error('Outbox worker ID must contain 1 to 255 characters')
  if (!Number.isSafeInteger(limit) || limit <= 0) throw new Error('Outbox claim limit must be a positive integer')
  if (!Number.isSafeInteger(leaseMs) || leaseMs <= 0) throw new Error('Outbox lease must be a positive integer')
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown outbox publication error'
}
