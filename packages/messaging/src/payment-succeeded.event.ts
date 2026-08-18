export const PAYMENT_SUCCEEDED_ROUTING_KEY = 'payment.succeeded.v1'
export const ORDER_PAYMENT_SUCCEEDED_QUEUE = 'order.payment-succeeded.v1'

export interface PaymentSucceededEvent {
  eventId: string
  occurredAt: string
  orderId: string
  paymentIntentId: string
  amount: string
}

export function parsePaymentSucceededEvent(value: unknown): PaymentSucceededEvent {
  if (!isRecord(value)) throw new TypeError('Payment-succeeded message must be an object')

  const { eventId, occurredAt, orderId, paymentIntentId, amount } = value
  if (typeof eventId !== 'string' || !eventId.trim() || eventId.length > 255) {
    throw new TypeError('Payment-succeeded message has an invalid event ID')
  }
  if (!isUuid(orderId)) throw new TypeError('Payment-succeeded message has an invalid order ID')
  if (typeof paymentIntentId !== 'string' || !paymentIntentId.trim() || paymentIntentId.length > 255) {
    throw new TypeError('Payment-succeeded message has an invalid PaymentIntent ID')
  }
  if (typeof occurredAt !== 'string' || Number.isNaN(Date.parse(occurredAt))) {
    throw new TypeError('Payment-succeeded message has an invalid timestamp')
  }
  if (typeof amount !== 'string' || !/^(0|[1-9]\d{0,5})\.\d{2}$/.test(amount) || amount === '0.00') {
    throw new TypeError('Payment-succeeded message has an invalid amount')
  }

  return { eventId, occurredAt, orderId, paymentIntentId, amount }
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
