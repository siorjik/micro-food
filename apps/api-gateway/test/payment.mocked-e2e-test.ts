import type { INestApplication } from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { of, throwError } from 'rxjs'
import request from 'supertest'
import type { App } from 'supertest/types'
import { createMockedGateway } from './gateway-mocked-test.helpers'

const webhookCalls: Array<{ payload: Uint8Array; signature: string }> = []
const paymentService = {
  handleStripeWebhook: (input: { payload: Uint8Array; signature: string }) => {
    webhookCalls.push(input)
    return input.signature === 'invalid'
      ? throwError(() => ({ code: status.INVALID_ARGUMENT }))
      : of({ received: true })
  }
}

describe('Gateway Payment API with mocked infrastructure', () => {
  let app: INestApplication
  let httpServer: App

  beforeAll(async () => {
    const gateway = await createMockedGateway({ payment: paymentService })
    app = gateway.app
    httpServer = gateway.httpServer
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
})
