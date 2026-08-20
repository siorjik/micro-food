export const PAYMENT_FAILED_ROUTING_KEY = 'payment.failed.v1'
export const PAYMENT_PROCESSING_ROUTING_KEY = 'payment.processing.v1'
export const PAYMENT_CANCELED_ROUTING_KEY = 'payment.canceled.v1'

export type PaymentLifecycleStatus = 'requires_payment_method' | 'processing' | 'canceled'

export interface PaymentStatusEvent {
  eventId: string
  occurredAt: string
  orderId: string
  paymentIntentId: string
  status: PaymentLifecycleStatus
  failureCode?: string
}

export function parsePaymentStatusEvent(value: unknown): PaymentStatusEvent {
  if (!isRecord(value)) throw new TypeError('Payment-status message must be an object')

  const { eventId, occurredAt, orderId, paymentIntentId, status, failureCode } = value
  if (typeof eventId !== 'string' || !eventId.trim() || eventId.length > 255) {
    throw new TypeError('Payment-status message has an invalid event ID')
  }
  if (!isUuid(orderId)) throw new TypeError('Payment-status message has an invalid order ID')
  if (typeof paymentIntentId !== 'string' || !paymentIntentId.trim() || paymentIntentId.length > 255) {
    throw new TypeError('Payment-status message has an invalid PaymentIntent ID')
  }
  if (typeof occurredAt !== 'string' || Number.isNaN(Date.parse(occurredAt))) {
    throw new TypeError('Payment-status message has an invalid timestamp')
  }
  if (status !== 'requires_payment_method' && status !== 'processing' && status !== 'canceled') {
    throw new TypeError('Payment-status message has an invalid status')
  }
  if (
    failureCode !== undefined &&
    (typeof failureCode !== 'string' || !failureCode.trim() || failureCode.length > 255)
  ) {
    throw new TypeError('Payment-status message has an invalid failure code')
  }

  return { eventId, occurredAt, orderId, paymentIntentId, status, failureCode }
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
