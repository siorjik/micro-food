export const ORDER_PAID_ROUTING_KEY = 'order.paid.v1'

export interface OrderPaidEvent {
  eventId: string
  occurredAt: string
  orderId: string
}

export function parseOrderPaidEvent(value: unknown): OrderPaidEvent {
  if (!isRecord(value)) throw new TypeError('Order-paid message must be an object')

  const { eventId, occurredAt, orderId } = value
  if (typeof eventId !== 'string' || !eventId.trim() || eventId.length > 255) {
    throw new TypeError('Order-paid message has an invalid event ID')
  }
  if (!isUuid(orderId)) throw new TypeError('Order-paid message has an invalid order ID')
  if (typeof occurredAt !== 'string' || Number.isNaN(Date.parse(occurredAt))) {
    throw new TypeError('Order-paid message has an invalid timestamp')
  }

  return { eventId, occurredAt, orderId }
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
