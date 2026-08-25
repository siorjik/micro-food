import type { INestApplication } from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { of, throwError } from 'rxjs'
import request from 'supertest'
import type { App } from 'supertest/types'
import { type ControllableRedisDouble, createGatewayComponent } from './gateway-component-test.helpers'

const webhookCalls: Array<{ payload: Uint8Array; signature: string }> = []
const paymentService = {
  handleStripeWebhook: (input: { payload: Uint8Array; signature: string }) => {
    webhookCalls.push(input)
    if (input.signature === 'invalid') return throwError(() => ({ code: status.INVALID_ARGUMENT }))
    if (input.signature === 'unavailable') return throwError(() => ({ code: status.UNAVAILABLE }))
    if (input.signature === 'unknown') return throwError(() => ({ code: status.UNKNOWN }))
    return of({ received: true })
  }
}

describe('Gateway Payment component', () => {
  let app: INestApplication
  let httpServer: App
  let redis: ControllableRedisDouble

  beforeAll(async () => {
    const gateway = await createGatewayComponent({ payment: paymentService })
    app = gateway.app
    httpServer = gateway.httpServer
    redis = gateway.redis
  })

  afterAll(async () => app.close())
  beforeEach(() => {
    webhookCalls.length = 0
  })

  it('preserves raw webhook bytes and maps Payment Service failures', async () => {
    const event = { id: 'evt_mock_failed', type: 'payment_intent.payment_failed' }
    const payload = JSON.stringify(event)

    await request(httpServer)
      .post('/api/v1/payments/stripe/webhook')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', 'invalid')
      .send(payload)
      .expect(400, { message: 'Stripe webhook signature is invalid', error: 'Bad Request', statusCode: 400 })

    await request(httpServer)
      .post('/api/v1/payments/stripe/webhook')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', 'valid-mock-signature')
      .send(payload)
      .expect(200, { received: true })

    const forwardedWebhook = webhookCalls[1]
    if (!forwardedWebhook) throw new Error('Expected the valid webhook to be forwarded')
    expect(Buffer.from(forwardedWebhook.payload).toString('utf8')).toBe(payload)
    expect(forwardedWebhook.signature).toBe('valid-mock-signature')
  })

  it('rejects a webhook without both payload and signature before calling Payment', async () => {
    await request(httpServer).post('/api/v1/payments/stripe/webhook').send('{}').expect(400)
    await request(httpServer)
      .post('/api/v1/payments/stripe/webhook')
      .set('Stripe-Signature', 'valid-mock-signature')
      .expect(400)

    expect(webhookCalls).toHaveLength(0)
  })

  it('bypasses Gateway throttling for provider-authenticated webhooks', async () => {
    const payload = JSON.stringify({ id: 'evt_throttle_bypass', type: 'payment_intent.processing' })
    redis.queueResult([101, 60, 1, 60])

    await request(httpServer)
      .post('/api/v1/payments/stripe/webhook')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', 'valid-provider-signature')
      .send(payload)
      .expect(200, { received: true })

    expect(Buffer.from(webhookCalls[0].payload).toString('utf8')).toBe(payload)
    expect(redis.evalCalls).toHaveLength(0)
  })

  it('maps Payment gRPC failures to stable HTTP responses', async () => {
    const payload = JSON.stringify({ id: 'evt_mapping' })
    const mappings = [
      ['invalid', 400],
      ['unavailable', 503],
      ['unknown', 500]
    ] as const

    for (const [signature, httpStatus] of mappings) {
      await request(httpServer)
        .post('/api/v1/payments/stripe/webhook')
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', signature)
        .send(payload)
        .expect(httpStatus)
    }
  })
})
