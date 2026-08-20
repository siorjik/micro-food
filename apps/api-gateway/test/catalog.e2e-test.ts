import type { INestApplication, INestMicroservice } from '@nestjs/common'
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { Test, type TestingModule } from '@nestjs/testing'
import { Transport, type MicroserviceOptions } from '@nestjs/microservices'
import { Redis } from 'ioredis'
import { Pool } from 'pg'
import request from 'supertest'
import type { App } from 'supertest/types'
import { createAuthService } from '../../auth-service/src/app.factory'
import { createCatalogService } from '../../catalog-service/src/app.factory'
import { createOrderService } from '../../order-service/src/app.factory'
import { AppModule as PaymentAppModule } from '../../payment-service/src/app.module'
import { STRIPE_CLIENT, type StripeClient } from '../../payment-service/src/payment/stripe.provider'
import { createApiGateway } from '../src/app.factory'
import { PAYMENT_PROTO_PATH, PAYMENT_V1_PACKAGE_NAME } from '@food/contracts/payment'

describe('Catalog and payment API', () => {
  let authService: INestMicroservice
  let catalogService: INestMicroservice
  let orderService: INestMicroservice
  let paymentService: INestMicroservice
  let paymentTestingModule: TestingModule
  let apiGateway: INestApplication
  let httpServer: App
  let database: Pool
  let redis: Redis
  let expiredHistory: { webhookEventId: string; outboxMessageId: string }

  beforeAll(async () => {
    database = new Pool({ connectionString: process.env.DATABASE_URL })
    redis = new Redis(process.env.REDIS_URL!)
    await Promise.all([clearDatabase(database), redis.flushdb()])
    expiredHistory = await seedExpiredPaymentHistory(database)

    authService = await createAuthService()
    catalogService = await createCatalogService()
    orderService = await createOrderService()
    paymentTestingModule = await Test.createTestingModule({ imports: [PaymentAppModule] })
      .overrideProvider(STRIPE_CLIENT)
      .useValue(fakeStripeClient)
      .compile()
    paymentService = paymentTestingModule.createNestMicroservice<MicroserviceOptions>({
      transport: Transport.GRPC,
      options: {
        package: PAYMENT_V1_PACKAGE_NAME,
        protoPath: PAYMENT_PROTO_PATH,
        url: process.env.PAYMENT_GRPC_URL
      }
    })
    await Promise.all([authService.listen(), catalogService.listen(), orderService.listen(), paymentService.listen()])

    apiGateway = await createApiGateway()
    await apiGateway.init()
    httpServer = apiGateway.getHttpServer() as App
  })

  afterAll(async () => {
    await apiGateway.close()
    await Promise.all([authService.close(), catalogService.close(), orderService.close(), paymentService.close()])
    await Promise.all([clearDatabase(database), redis.flushdb()])
    await Promise.all([database.end(), redis.quit()])
  })

  it('requires authentication for catalog and order requests', async () => {
    await request(httpServer).get('/api/v1/catalog/menu').expect(401)
    await request(httpServer).post('/api/v1/orders').send({ items: [] }).expect(401)
  })

  it('cleans expired payment delivery history', async () => {
    await waitFor(async () => {
      const result = await database.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM payment.stripe_webhook_events WHERE event_id = $1',
        [expiredHistory.webhookEventId]
      )
      return result.rows[0]?.count === '0'
    })

    const outbox = await database.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM payment.outbox WHERE message_id = $1',
      [expiredHistory.outboxMessageId]
    )
    expect(outbox.rows[0]?.count).toBe('0')
  })

  it('authorizes writes and serves menu-item reads through gRPC', async () => {
    const email = `catalog-${randomUUID()}@example.com`
    const password = 'password1'
    const registration = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({ email, password, name: 'Catalog Admin' })
      .expect(201)
    const userId = readStringField(registration.body as unknown, 'id', 'Registration response')

    const customerLogin = await request(httpServer).post('/api/v1/auth/login').send({ email, password }).expect(200)
    const customerAccessToken = readStringField(customerLogin.body as unknown, 'accessToken', 'Login response')

    await request(httpServer)
      .post('/api/v1/catalog/categories')
      .set('Authorization', `Bearer ${customerAccessToken}`)
      .send({ name: 'Forbidden Category' })
      .expect(403)

    await database.query("UPDATE auth.users SET role = 'admin' WHERE id = $1", [userId])
    const adminLogin = await request(httpServer).post('/api/v1/auth/login').send({ email, password }).expect(200)
    const adminAccessToken = readStringField(adminLogin.body as unknown, 'accessToken', 'Admin login response')

    const authorization = `Bearer ${adminAccessToken}`
    const categoryResponse = await request(httpServer)
      .post('/api/v1/catalog/categories')
      .set('Authorization', authorization)
      .send({ name: 'Pizzas', description: 'Freshly baked pizzas.' })
      .expect(201)
    const categoryId = readStringField(categoryResponse.body as unknown, 'id', 'Category response')

    const menuItemResponse = await request(httpServer)
      .post('/api/v1/catalog/menu-items')
      .set('Authorization', authorization)
      .send({ categoryId, name: 'Margherita Pizza', price: '12.50' })
      .expect(201)
    const menuItemId = readStringField(menuItemResponse.body as unknown, 'id', 'Menu item response')

    const menuResponse = await request(httpServer)
      .get('/api/v1/catalog/menu')
      .set('Authorization', authorization)
      .expect(200)

    expect(menuResponse.body as unknown).toMatchObject({
      categories: [{ id: categoryId, menuItems: [{ id: menuItemId, price: '12.50' }] }]
    })

    await request(httpServer)
      .get(`/api/v1/catalog/menu-items/${String(menuItemId)}`)
      .set('Authorization', authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ id: menuItemId, categoryId })
      })

    await request(httpServer)
      .get('/api/v1/catalog/menu-items')
      .query({ ids: [menuItemId, menuItemId] })
      .set('Authorization', authorization)
      .expect(200)
      .expect(({ body }) => {
        const responseBody = body as unknown

        expect(responseBody).toMatchObject({ menuItems: [{ id: menuItemId }] })
      })

    await request(httpServer)
      .post('/api/v1/orders')
      .set('Authorization', authorization)
      .send({ items: [{ menuItemId, quantity: 2 }] })
      .expect(201)
      .expect(({ body }) => {
        expect(body as unknown).toMatchObject({
          customerId: userId,
          status: 'pending',
          totalAmount: '25.00',
          items: [
            {
              menuItemId,
              nameSnapshot: 'Margherita Pizza',
              unitPriceSnapshot: '12.50',
              quantity: 2,
              totalPrice: '25.00'
            }
          ]
        })
      })
  })

  it('handles failed and successful payments through Gateway endpoints', async () => {
    const { accessToken, menuItemId } = await createCustomerAndMenuItem(httpServer, database)
    const authorization = `Bearer ${accessToken}`
    const orderResponse = await request(httpServer)
      .post('/api/v1/orders')
      .set('Authorization', authorization)
      .send({ items: [{ menuItemId, quantity: 2 }] })
      .expect(201)
    const orderId = readStringField(orderResponse.body as unknown, 'id', 'Order response')

    const firstPayment = await request(httpServer)
      .post(`/api/v1/orders/${orderId}/payment`)
      .set('Authorization', authorization)
      .expect(201)
    const paymentIntentId = readStringField(firstPayment.body as unknown, 'paymentIntentId', 'Payment response')
    expect(firstPayment.body as unknown).toMatchObject({ status: 'requires_payment_method' })

    await request(httpServer)
      .post(`/api/v1/orders/${orderId}/payment`)
      .set('Authorization', authorization)
      .expect(201)
      .expect(({ body }) => expect(body as unknown).toMatchObject({ paymentIntentId }))
    expect(fakeStripeState.createCalls).toBe(1)

    await request(httpServer)
      .get(`/api/v1/orders/${orderId}/payment`)
      .set('Authorization', authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body as unknown).toMatchObject({
          orderId,
          paymentIntentId,
          status: 'requires_payment_method',
          retryable: true
        })
      })

    const failedEvent = paymentIntentEvent({
      type: 'payment_intent.payment_failed',
      orderId,
      paymentIntentId,
      amount: 2500,
      created: Math.floor(Date.now() / 1000),
      failureCode: 'insufficient_funds'
    })
    await request(httpServer)
      .post('/api/v1/payments/stripe/webhook')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', 't=0,v1=invalid')
      .send(JSON.stringify(failedEvent))
      .expect(400)
    await postSignedWebhook(httpServer, failedEvent).expect(200, { received: true })

    await waitFor(async () => {
      const response = await request(httpServer)
        .get(`/api/v1/orders/${orderId}/payment`)
        .set('Authorization', authorization)
      return response.status === 200 && hasStringField(response.body as unknown, 'failureCode', 'insufficient_funds')
    })
    const pendingOrder = await database.query<{ status: string }>('SELECT status FROM orders.orders WHERE id = $1', [
      orderId
    ])
    expect(pendingOrder.rows[0]?.status).toBe('pending')

    const succeededEvent = paymentIntentEvent({
      type: 'payment_intent.succeeded',
      orderId,
      paymentIntentId,
      amount: 2500,
      created: failedEvent.created + 1
    })
    await postSignedWebhook(httpServer, succeededEvent).expect(200, { received: true })
    await postSignedWebhook(httpServer, succeededEvent).expect(200, { received: true })

    await waitFor(async () => {
      const result = await database.query<{ status: string }>('SELECT status FROM orders.orders WHERE id = $1', [
        orderId
      ])
      return result.rows[0]?.status === 'paid'
    })

    await request(httpServer)
      .get(`/api/v1/orders/${orderId}/payment`)
      .set('Authorization', authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body as unknown).toMatchObject({ orderId, paymentIntentId, status: 'succeeded', retryable: false })
      })

    const outboxResult = await database.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM payment.outbox WHERE message_id = $1',
      [succeededEvent.id]
    )
    expect(outboxResult.rows[0]?.count).toBe('1')
  })
})

async function clearDatabase(database: Pool): Promise<void> {
  await database.query(
    'TRUNCATE TABLE payment.outbox, payment.stripe_webhook_events, payment.payments, orders.order_items, orders.orders, catalog.menu_items, catalog.categories, auth.sessions, auth.users CASCADE'
  )
}

async function seedExpiredPaymentHistory(database: Pool) {
  const webhookEventId = `evt_expired_${randomUUID().replaceAll('-', '')}`
  const outboxMessageId = `evt_expired_${randomUUID().replaceAll('-', '')}`
  const expiredAt = new Date(Date.now() - 31 * 24 * 60 * 60 * 1_000)

  await Promise.all([
    database.query(
      `INSERT INTO payment.stripe_webhook_events
         (event_id, type, object_id, event_created_at, outcome, processed_at)
       VALUES ($1, 'payment_intent.succeeded', 'pi_expired', $2, 'applied', $2)`,
      [webhookEventId, expiredAt]
    ),
    database.query(
      `INSERT INTO payment.outbox
         (routing_key, message_id, payload, created_at, published_at)
       VALUES ('payment.succeeded.v1', $1, '{}'::jsonb, $2, $2)`,
      [outboxMessageId, expiredAt]
    )
  ])

  return { webhookEventId, outboxMessageId }
}

const fakeStripeState = {
  createCalls: 0,
  intents: new Map<string, Record<string, unknown>>()
}

const fakeStripeClient = {
  paymentIntents: {
    create: (parameters: { amount: number; currency: string; metadata?: Record<string, string> }) => {
      fakeStripeState.createCalls += 1
      const id = `pi_e2e_${randomUUID().replaceAll('-', '')}`
      const intent = {
        id,
        amount: parameters.amount,
        amount_received: 0,
        currency: parameters.currency,
        status: 'requires_payment_method',
        client_secret: `${id}_secret_e2e`,
        metadata: parameters.metadata ?? {}
      }
      fakeStripeState.intents.set(id, intent)
      return Promise.resolve(intent)
    },
    retrieve: (id: string) => {
      const intent = fakeStripeState.intents.get(id)
      return intent ? Promise.resolve(intent) : Promise.reject(new Error(`Unknown test PaymentIntent: ${id}`))
    }
  },
  webhooks: {
    constructEvent: (payload: Uint8Array, signature: string, secret: string) => {
      const body = Buffer.from(payload).toString('utf8')
      verifyTestWebhookSignature(body, signature, secret)
      return JSON.parse(body) as unknown
    }
  }
} as unknown as StripeClient

async function createCustomerAndMenuItem(httpServer: App, database: Pool) {
  const email = `payment-${randomUUID()}@example.com`
  const password = 'password1'
  const registration = await request(httpServer)
    .post('/api/v1/auth/register')
    .send({ email, password, name: 'Payment Customer' })
    .expect(201)
  const userId = readStringField(registration.body as unknown, 'id', 'Registration response')
  await database.query("UPDATE auth.users SET role = 'admin' WHERE id = $1", [userId])

  const login = await request(httpServer).post('/api/v1/auth/login').send({ email, password }).expect(200)
  const accessToken = readStringField(login.body as unknown, 'accessToken', 'Login response')
  const authorization = `Bearer ${accessToken}`
  const category = await request(httpServer)
    .post('/api/v1/catalog/categories')
    .set('Authorization', authorization)
    .send({ name: `Payments ${randomUUID()}` })
    .expect(201)
  const categoryId = readStringField(category.body as unknown, 'id', 'Category response')
  const menuItem = await request(httpServer)
    .post('/api/v1/catalog/menu-items')
    .set('Authorization', authorization)
    .send({ categoryId, name: 'Payment Test Meal', price: '12.50' })
    .expect(201)

  return { accessToken, menuItemId: readStringField(menuItem.body as unknown, 'id', 'Menu item response') }
}

function paymentIntentEvent(input: {
  type: 'payment_intent.payment_failed' | 'payment_intent.succeeded'
  orderId: string
  paymentIntentId: string
  amount: number
  created: number
  failureCode?: string
}) {
  return {
    id: `evt_e2e_${randomUUID().replaceAll('-', '')}`,
    object: 'event',
    type: input.type,
    created: input.created,
    data: {
      object: {
        id: input.paymentIntentId,
        object: 'payment_intent',
        amount: input.amount,
        amount_received: input.type === 'payment_intent.succeeded' ? input.amount : 0,
        currency: 'usd',
        status: input.type === 'payment_intent.succeeded' ? 'succeeded' : 'requires_payment_method',
        metadata: { order_id: input.orderId },
        last_payment_error: input.failureCode ? { code: 'card_declined', decline_code: input.failureCode } : null
      }
    }
  }
}

function postSignedWebhook(httpServer: App, event: ReturnType<typeof paymentIntentEvent>) {
  const payload = JSON.stringify(event)
  const timestamp = Math.floor(Date.now() / 1000)
  const signature = createHmac('sha256', process.env.STRIPE_WEBHOOK_SECRET!)
    .update(`${timestamp}.${payload}`)
    .digest('hex')

  return request(httpServer)
    .post('/api/v1/payments/stripe/webhook')
    .set('Content-Type', 'application/json')
    .set('Stripe-Signature', `t=${timestamp},v1=${signature}`)
    .send(payload)
}

function verifyTestWebhookSignature(payload: string, header: string, secret: string): void {
  const fields = new Map(header.split(',').map((entry) => entry.split('=', 2) as [string, string]))
  const timestamp = fields.get('t')
  const signature = fields.get('v1')
  if (!timestamp || !signature) throw new Error('Invalid test webhook signature')

  const expected = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest()
  const actual = Buffer.from(signature, 'hex')
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new Error('Invalid test webhook signature')
  }
}

async function waitFor(predicate: () => Promise<boolean>, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(`Condition was not met within ${timeoutMs}ms`)
}

function readStringField(value: unknown, field: string, responseName: string): string {
  if (typeof value !== 'object' || value === null || !(field in value)) {
    throw new Error(`${responseName} did not contain ${field}`)
  }

  const fieldValue: unknown = value[field as keyof typeof value]

  if (typeof fieldValue !== 'string') {
    throw new Error(`${responseName} did not contain a string ${field}`)
  }

  return fieldValue
}

function hasStringField(value: unknown, field: string, expected: string): boolean {
  return (
    typeof value === 'object' && value !== null && field in value && value[field as keyof typeof value] === expected
  )
}
