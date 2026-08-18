import { Injectable } from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { RpcException } from '@nestjs/microservices'
import type { GetAllKitchenTicketsResponse, KitchenTicket as KitchenTicketResponse } from '@food/contracts/kitchen'
import type { KitchenTicket } from '../db/schema'
import { KitchenTicketRepository } from '../repositories/kitchen-ticket.repository'

@Injectable()
export class KitchenService {
  constructor(private readonly tickets: KitchenTicketRepository) {}

  async getAll(): Promise<GetAllKitchenTicketsResponse> {
    return { tickets: (await this.tickets.findAll()).map(mapKitchenTicket) }
  }

  async getById(id: string): Promise<KitchenTicketResponse> {
    if (!isUuid(id)) {
      throw new RpcException({ code: status.INVALID_ARGUMENT, message: 'Kitchen ticket ID must be a UUID' })
    }

    const ticket = await this.tickets.findById(id)
    if (!ticket) throw new RpcException({ code: status.NOT_FOUND, message: 'Kitchen ticket not found' })
    return mapKitchenTicket(ticket)
  }
}

function mapKitchenTicket(ticket: KitchenTicket): KitchenTicketResponse {
  return {
    id: ticket.id,
    orderId: ticket.orderId,
    status: ticket.status,
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
    startedAt: ticket.startedAt?.toISOString(),
    readyAt: ticket.readyAt?.toISOString()
  }
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}
