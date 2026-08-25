import type { INestApplication } from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { UserRole } from '@food/contracts/roles'
import { randomUUID } from 'node:crypto'
import { of, throwError } from 'rxjs'
import request from 'supertest'
import type { App } from 'supertest/types'
import {
  authorizationFor,
  createGatewayComponent,
  readAuthorization,
  readRequestId
} from './gateway-component-test.helpers'

const jestApi = (import.meta as ImportMeta & { jest: typeof jest }).jest
const ticketId = randomUUID()
const orderId = randomUUID()
const ticket = {
  id: ticketId,
  orderId,
  status: 'queued',
  createdAt: '2026-08-25T12:00:00.000Z',
  updatedAt: '2026-08-25T12:00:00.000Z'
}
const kitchenService = {
  getAll: mockedResponse({ tickets: [ticket] }),
  getById: mockedResponse(ticket)
}

describe('Gateway Kitchen component', () => {
  let app: INestApplication
  let httpServer: App

  beforeAll(async () => {
    const gateway = await createGatewayComponent({ kitchen: kitchenService })
    app = gateway.app
    httpServer = gateway.httpServer
  })

  afterAll(async () => app.close())
  beforeEach(() => jestApi.clearAllMocks())

  it('returns all tickets for a kitchen role and forwards authorization and request ID', async () => {
    const authorization = authorizationFor(UserRole.Kitchen)
    const response = await request(httpServer)
      .get('/api/v1/kitchen/tickets')
      .set('Authorization', authorization)
      .set('x-request-id', '12D7066C-8E91-4C84-953A-291267FDB0A6')
      .expect('x-request-id', '12d7066c-8e91-4c84-953a-291267fdb0a6')
      .expect(200, { tickets: [ticket] })

    const [input, metadata] = kitchenService.getAll.mock.calls[0]
    expect(input).toEqual({})
    expect(readAuthorization(metadata)).toBe(authorization)
    expect(readRequestId(metadata)).toBe(response.headers['x-request-id'])
  })

  it('returns one ticket for an admin role', async () => {
    const authorization = authorizationFor(UserRole.Admin)

    await request(httpServer)
      .get(`/api/v1/kitchen/tickets/${ticketId}`)
      .set('Authorization', authorization)
      .expect(200, ticket)

    const [input, metadata] = kitchenService.getById.mock.calls[0]
    expect(input).toEqual({ id: ticketId })
    expect(readAuthorization(metadata)).toBe(authorization)
  })

  it('rejects missing, insufficient, and invalid requests before invoking Kitchen', async () => {
    await request(httpServer).get('/api/v1/kitchen/tickets').expect(401)
    await request(httpServer)
      .get('/api/v1/kitchen/tickets')
      .set('Authorization', authorizationFor(UserRole.Customer))
      .expect(403)
    await request(httpServer)
      .get('/api/v1/kitchen/tickets/not-a-uuid')
      .set('Authorization', authorizationFor(UserRole.Kitchen))
      .expect(400)

    expect(kitchenService.getAll).not.toHaveBeenCalled()
    expect(kitchenService.getById).not.toHaveBeenCalled()
  })

  it('maps Kitchen gRPC failures to stable HTTP responses', async () => {
    const authorization = authorizationFor(UserRole.Kitchen)
    const mappings = [
      [status.INVALID_ARGUMENT, 400],
      [status.UNAUTHENTICATED, 401],
      [status.PERMISSION_DENIED, 403],
      [status.NOT_FOUND, 404],
      [status.UNAVAILABLE, 503],
      [status.UNKNOWN, 500]
    ] as const

    for (const [grpcStatus, httpStatus] of mappings) {
      kitchenService.getAll.mockImplementationOnce(() =>
        throwError(() => ({ code: grpcStatus, details: 'Controlled downstream failure' }))
      )
      await request(httpServer).get('/api/v1/kitchen/tickets').set('Authorization', authorization).expect(httpStatus)
    }
  })
})

function mockedResponse<T>(value: T) {
  return jestApi.fn((...arguments_: unknown[]) => {
    void arguments_
    return of(value)
  })
}
