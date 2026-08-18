import { Inject, Injectable } from '@nestjs/common'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { DATABASE_CONNECTION, type Database } from '../db'
import { KitchenTicketStatus, kitchenTickets, type KitchenTicket } from '../db/schema'

export interface QueuedKitchenTicket {
  ticket: KitchenTicket
  created: boolean
}

@Injectable()
export class KitchenTicketRepository {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Database) {}

  async createQueued(orderId: string): Promise<QueuedKitchenTicket> {
    const [created] = await this.db
      .insert(kitchenTickets)
      .values({ orderId })
      .onConflictDoNothing({ target: kitchenTickets.orderId })
      .returning()

    if (created) return { ticket: created, created: true }

    const ticket = await this.findByOrderId(orderId)
    if (!ticket) throw new Error(`Kitchen ticket conflict could not be resolved for order: ${orderId}`)
    return { ticket, created: false }
  }

  async start(ticketId: string): Promise<KitchenTicket> {
    const [updated] = await this.db
      .update(kitchenTickets)
      .set({ status: KitchenTicketStatus.Preparing, startedAt: new Date() })
      .where(and(eq(kitchenTickets.id, ticketId), eq(kitchenTickets.status, KitchenTicketStatus.Queued)))
      .returning()

    if (updated) return updated

    const ticket = await this.findById(ticketId)
    if (ticket?.status === KitchenTicketStatus.Preparing || ticket?.status === KitchenTicketStatus.Ready) return ticket
    throw new Error(`Kitchen ticket could not be started: ${ticketId}`)
  }

  async markReady(ticketId: string): Promise<KitchenTicket> {
    const [updated] = await this.db
      .update(kitchenTickets)
      .set({ status: KitchenTicketStatus.Ready, readyAt: new Date() })
      .where(and(eq(kitchenTickets.id, ticketId), eq(kitchenTickets.status, KitchenTicketStatus.Preparing)))
      .returning()

    if (updated) return updated

    const ticket = await this.findById(ticketId)
    if (ticket?.status === KitchenTicketStatus.Ready) return ticket
    throw new Error(`Kitchen ticket could not be marked ready: ${ticketId}`)
  }

  async markFailed(ticketId: string): Promise<boolean> {
    const [updated] = await this.db
      .update(kitchenTickets)
      .set({ status: KitchenTicketStatus.Failed })
      .where(
        and(
          eq(kitchenTickets.id, ticketId),
          inArray(kitchenTickets.status, [KitchenTicketStatus.Queued, KitchenTicketStatus.Preparing])
        )
      )
      .returning({ id: kitchenTickets.id })

    return updated !== undefined
  }

  findAll(): Promise<KitchenTicket[]> {
    return this.db.select().from(kitchenTickets).orderBy(desc(kitchenTickets.createdAt), desc(kitchenTickets.id))
  }

  async findById(ticketId: string): Promise<KitchenTicket | undefined> {
    const [ticket] = await this.db.select().from(kitchenTickets).where(eq(kitchenTickets.id, ticketId)).limit(1)
    return ticket
  }

  private async findByOrderId(orderId: string): Promise<KitchenTicket | undefined> {
    const [ticket] = await this.db.select().from(kitchenTickets).where(eq(kitchenTickets.orderId, orderId)).limit(1)
    return ticket
  }
}
