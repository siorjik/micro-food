import { fileURLToPath } from 'node:url'

export * from './generated/kitchen.js'

export const KITCHEN_PROTO_PATH = fileURLToPath(new URL('../proto/kitchen.proto', import.meta.url))

export const KITCHEN_TICKET_STATUSES = ['queued', 'preparing', 'ready', 'failed'] as const
export type KitchenTicketStatus = (typeof KITCHEN_TICKET_STATUSES)[number]
