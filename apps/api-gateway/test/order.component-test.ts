import type { INestApplication } from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { UserRole } from '@food/contracts/roles'
import { randomUUID } from 'node:crypto'
import { of, throwError } from 'rxjs'
import request from 'supertest'
import type { App } from 'supertest/types'
import { authorizationFor, createGatewayComponent, readAuthorization } from './gateway-component-test.helpers'

const customerId = randomUUID()
const orderId = randomUUID()
const menuItemId = randomUUID()
const paymentIntentId = 'pi_mock_payment'
const createOrderCalls: unknown[][] = []
const createPaymentCalls: unknown[][] = []
const getPaymentCalls: unknown[][] = []
let nextCreateOrderError: unknown
const orderService = {
  createOrder: (...arguments_: unknown[]) => {
    createOrderCalls.push(arguments_)
    if (nextCreateOrderError) {
      const error = nextCreateOrderError
      nextCreateOrderError = undefined
      return throwError(() => error)
    }
    return of({
      id: orderId,
      customerId,
      status: 'pending',
      totalAmount: '25.00',
      items: [{ menuItemId, name: 'Pizza', unitPrice: '12.50', quantity: 2, totalPrice: '25.00' }]
    })
  },
  createOrderPayment: (...arguments_: unknown[]) => {
    createPaymentCalls.push(arguments_)
    return of({ paymentIntentId, clientSecret: `${paymentIntentId}_secret`, status: 'requires_payment_method' })
  },
  getOrderPayment: (...arguments_: unknown[]) => {
    getPaymentCalls.push(arguments_)
    return of({
      orderId,
      paymentIntentId,
      status: 'requires_payment_method',
      retryable: true,
      failureCode: 'insufficient_funds'
    })
  }
}

describe('Gateway Order component', () => {
  let app: INestApplication
  let httpServer: App

  beforeAll(async () => {
    const gateway = await createGatewayComponent({ order: orderService })
    app = gateway.app
    httpServer = gateway.httpServer
  })

  afterAll(async () => app.close())
  beforeEach(() => {
    createOrderCalls.length = 0
    createPaymentCalls.length = 0
    getPaymentCalls.length = 0
    nextCreateOrderError = undefined
  })

  it('enforces JWT authentication for every Order route', async () => {
    await request(httpServer)
      .post('/api/v1/orders')
      .send({ items: [{ menuItemId, quantity: 2 }] })
      .expect(401)
    await request(httpServer).post(`/api/v1/orders/${orderId}/payment`).expect(401)
    await request(httpServer).get(`/api/v1/orders/${orderId}/payment`).expect(401)

    expect(createOrderCalls).toHaveLength(0)
    expect(createPaymentCalls).toHaveLength(0)
    expect(getPaymentCalls).toHaveLength(0)
  })

  it('validates and forwards order creation to mocked gRPC', async () => {
    const authorization = authorizationFor(UserRole.Customer, customerId)
    const body = { items: [{ menuItemId, quantity: 2 }] }

    await request(httpServer)
      .post('/api/v1/orders')
      .set('Authorization', authorization)
      .send(body)
      .expect(201)
      .expect({
        id: orderId,
        customerId,
        status: 'pending',
        totalAmount: '25.00',
        items: [{ menuItemId, name: 'Pizza', unitPrice: '12.50', quantity: 2, totalPrice: '25.00' }]
      })

    expect(createOrderCalls[0]?.[0]).toEqual(body)
    expect(readAuthorization(createOrderCalls[0]?.[1])).toBe(authorization)
  })

  it('rejects invalid order creation input before calling gRPC', async () => {
    const authorization = authorizationFor(UserRole.Customer, customerId)

    await request(httpServer)
      .post('/api/v1/orders')
      .set('Authorization', authorization)
      .send({ items: [{ menuItemId: 'not-a-uuid', quantity: 0 }], totalAmount: '1.00' })
      .expect(400)

    expect(createOrderCalls).toHaveLength(0)
  })

  it('forwards order payment creation and status reads to mocked gRPC', async () => {
    const authorization = authorizationFor(UserRole.Customer, customerId)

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

  it('rejects invalid payment route UUIDs before calling gRPC', async () => {
    const authorization = authorizationFor(UserRole.Customer, customerId)

    await request(httpServer).post('/api/v1/orders/not-a-uuid/payment').set('Authorization', authorization).expect(400)
    await request(httpServer).get('/api/v1/orders/not-a-uuid/payment').set('Authorization', authorization).expect(400)

    expect(createPaymentCalls).toHaveLength(0)
    expect(getPaymentCalls).toHaveLength(0)
  })

  it('maps Order gRPC failures to stable HTTP responses', async () => {
    const authorization = authorizationFor(UserRole.Customer, customerId)
    const body = { items: [{ menuItemId, quantity: 2 }] }
    const mappings = [
      [status.INVALID_ARGUMENT, 400],
      [status.UNAUTHENTICATED, 401],
      [status.PERMISSION_DENIED, 403],
      [status.NOT_FOUND, 404],
      [status.FAILED_PRECONDITION, 409],
      [status.UNAVAILABLE, 503],
      [status.UNKNOWN, 500]
    ] as const

    for (const [grpcStatus, httpStatus] of mappings) {
      nextCreateOrderError = { code: grpcStatus, details: 'Controlled downstream failure' }
      await request(httpServer).post('/api/v1/orders').set('Authorization', authorization).send(body).expect(httpStatus)
    }
  })
})
