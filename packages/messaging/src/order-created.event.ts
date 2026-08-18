export const ORDER_CREATED_ROUTING_KEY = 'order.created.v1'
export const PAYMENT_ORDER_CREATED_QUEUE = 'payment.order-created.v1'

export interface OrderCreatedEvent {
  eventId: string
  occurredAt: string
  orderId: string
  amount: string
}

export function parseOrderCreatedEvent(value: unknown): OrderCreatedEvent {
  if (!isRecord(value)) throw new TypeError('Order-created message must be an object')

  const { eventId, occurredAt, orderId, amount } = value
  if (!isUuid(eventId) || !isUuid(orderId)) throw new TypeError('Order-created message has invalid IDs')
  if (typeof occurredAt !== 'string' || Number.isNaN(Date.parse(occurredAt))) {
    throw new TypeError('Order-created message has an invalid timestamp')
  }
  if (typeof amount !== 'string' || !/^(0|[1-9]\d{0,7})\.\d{2}$/.test(amount)) {
    throw new TypeError('Order-created message has an invalid amount')
  }
  return { eventId, occurredAt, orderId, amount }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  )
}
