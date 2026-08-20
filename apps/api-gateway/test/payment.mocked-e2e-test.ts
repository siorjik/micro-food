import type { INestApplication } from '@nestjs/common'
import { ValidationPipe, VersioningType } from '@nestjs/common'
import { Metadata, status } from '@grpc/grpc-js'
import type { ClientGrpc } from '@nestjs/microservices'
import { Test } from '@nestjs/testing'
import { REDIS_CLIENT, type RedisClient } from '@food/redis'
import { createSign, randomUUID } from 'node:crypto'
import { of, throwError } from 'rxjs'
import request from 'supertest'
import type { App } from 'supertest/types'
import { AppModule } from '../src/app.module'
import { AUTH_GRPC_CLIENT } from '../src/auth/auth.constants'
import { CATALOG_GRPC_CLIENT } from '../src/catalog/catalog.constants'
import { KITCHEN_GRPC_CLIENT } from '../src/kitchen/kitchen.constants'
import { ORDER_GRPC_CLIENT } from '../src/order/order.constants'
import { PAYMENT_GRPC_CLIENT } from '../src/payment/payment.constants'

describe('Gateway payment API with mocked infrastructure', () => {
  let app: INestApplication
  let httpServer: App

  const customerId = randomUUID()
  const orderId = randomUUID()
  const paymentIntentId = 'pi_mock_payment'
  const createPaymentCalls: unknown[][] = []
  const getPaymentCalls: unknown[][] = []
  const webhookCalls: Array<{ payload: Uint8Array; signature: string }> = []
  const orderService = {
    createOrder: () =>
      of({
        id: orderId,
        customerId,
        status: 'pending',
        totalAmount: '25.00',
        items: []
      }),
    createOrderPayment: (...args: unknown[]) => {
      createPaymentCalls.push(args)
      return of({ paymentIntentId, clientSecret: `${paymentIntentId}_secret`, status: 'requires_payment_method' })
    },
    getOrderPayment: (...args: unknown[]) => {
      getPaymentCalls.push(args)
      return of({
        orderId,
        paymentIntentId,
        status: 'requires_payment_method',
        retryable: true,
        failureCode: 'insufficient_funds'
      })
    }
  }
  const paymentService = {
    handleStripeWebhook: (input: { payload: Uint8Array; signature: string }) => {
      webhookCalls.push(input)
      if (input.signature === 'invalid') {
        return throwError(() => ({ code: status.INVALID_ARGUMENT }))
      }

      return of({ received: true })
    }
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(REDIS_CLIENT)
      .useValue(fakeRedis)
      .overrideProvider(AUTH_GRPC_CLIENT)
      .useValue(fakeGrpcClient({}))
      .overrideProvider(CATALOG_GRPC_CLIENT)
      .useValue(fakeGrpcClient({}))
      .overrideProvider(KITCHEN_GRPC_CLIENT)
      .useValue(fakeGrpcClient({}))
      .overrideProvider(ORDER_GRPC_CLIENT)
      .useValue(fakeGrpcClient(orderService))
      .overrideProvider(PAYMENT_GRPC_CLIENT)
      .useValue(fakeGrpcClient(paymentService))
      .compile()

    app = module.createNestApplication({ rawBody: true })
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' })
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }))
    app.setGlobalPrefix('/api')
    await app.init()
    httpServer = app.getHttpServer() as App
  })

  afterAll(async () => {
    await app.close()
  })

  beforeEach(() => {
    createPaymentCalls.length = 0
    getPaymentCalls.length = 0
    webhookCalls.length = 0
  })

  it('enforces JWT authentication without Auth Service or a database', async () => {
    await request(httpServer).post(`/api/v1/orders/${orderId}/payment`).expect(401)
    expect(createPaymentCalls).toHaveLength(0)
  })

  it('forwards order payment creation and status reads to mocked gRPC', async () => {
    const authorization = `Bearer ${createAccessToken(customerId)}`

    await request(httpServer)
      .post(`/api/v1/orders/${orderId}/payment`)
      .set('Authorization', authorization)
      .expect(201)
      .expect({ paymentIntentId, clientSecret: `${paymentIntentId}_secret`, status: 'requires_payment_method' })

    await request(httpServer)
      .get(`/api/v1/orders/${orderId}/payment`)
      .set('Authorization', authorization)
      .expect(200)
      .expect({
        orderId,
        paymentIntentId,
        status: 'requires_payment_method',
        retryable: true,
        failureCode: 'insufficient_funds'
      })

    expect(createPaymentCalls[0]?.[0]).toEqual({ orderId })
    expect(readAuthorization(createPaymentCalls[0]?.[1])).toBe(authorization)
    expect(getPaymentCalls[0]?.[0]).toEqual({ orderId })
    expect(readAuthorization(getPaymentCalls[0]?.[1])).toBe(authorization)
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
    if (!forwardedWebhook) {
      throw new Error('Expected the valid webhook to be forwarded')
    }
    expect(Buffer.from(forwardedWebhook.payload).toString('utf8')).toBe(payload)
    expect(forwardedWebhook.signature).toBe('valid-mock-signature')
  })
})

const fakeRedis = {
  eval: () => Promise.resolve([1, 60, 0, 0]),
  quit: () => Promise.resolve('OK'),
  disconnect: () => undefined
} as unknown as RedisClient

function fakeGrpcClient(service: object): ClientGrpc {
  return { getService: () => service } as unknown as ClientGrpc
}

function readAuthorization(value: unknown): string | undefined {
  if (!(value instanceof Metadata)) {
    return undefined
  }

  const entries: unknown = value.get('authorization')
  return Array.isArray(entries) && typeof entries[0] === 'string' ? entries[0] : undefined
}

function createAccessToken(customerId: string): string {
  const now = Math.floor(Date.now() / 1000)
  const header = encodeJson({ alg: 'ES256', typ: 'JWT' })
  const payload = encodeJson({
    sub: customerId,
    sid: randomUUID(),
    email: 'payment-mock@example.com',
    role: 'customer',
    type: 'access',
    jti: randomUUID(),
    iat: now,
    exp: now + 900,
    iss: process.env.JWT_ISSUER,
    aud: process.env.JWT_AUDIENCE
  })
  const unsignedToken = `${header}.${payload}`
  const signature = createSign('SHA256')
    .update(unsignedToken)
    .sign({
      key: Buffer.from(process.env.JWT_ACCESS_PRIVATE!, 'base64'),
      dsaEncoding: 'ieee-p1363'
    })

  return `${unsignedToken}.${signature.toString('base64url')}`
}

function encodeJson(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url')
}
