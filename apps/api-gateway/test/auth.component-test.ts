import type { INestApplication } from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { UserRole } from '@food/contracts/roles'
import { generateKeyPairSync, randomUUID } from 'node:crypto'
import { of, throwError } from 'rxjs'
import request from 'supertest'
import type { App } from 'supertest/types'
import {
  authorizationFor,
  type ControllableRedisDouble,
  createGatewayComponent,
  readAuthorization,
  readRequestId,
  readSetCookie
} from './gateway-component-test.helpers'

const jestApi = (import.meta as ImportMeta & { jest: typeof jest }).jest
const customerId = randomUUID()
const authUser = {
  id: customerId,
  email: 'user@example.com',
  name: 'Test User',
  role: UserRole.Customer,
  createdAt: '2026-08-24T12:00:00.000Z'
}

const authService = {
  check: mockedResponse({ service: 'auth-service', status: 'ok' }),
  register: mockedResponse(authUser),
  login: mockedResponse({
    user: authUser,
    accessToken: 'access-login',
    expiresIn: 900,
    refreshToken: 'refresh-login',
    refreshTokenExpiresIn: 2_592_000
  }),
  refresh: mockedResponse({
    accessToken: 'access-refreshed',
    expiresIn: 900,
    refreshToken: 'refresh-rotated',
    refreshTokenExpiresIn: 2_592_000
  }),
  logout: mockedResponse({ success: true }),
  updateUser: mockedResponse({ ...authUser, email: 'updated@example.com', name: 'Updated User' }),
  updatePassword: mockedResponse({ success: true })
}

describe('Gateway Auth component', () => {
  let app: INestApplication
  let httpServer: App
  let redis: ControllableRedisDouble

  beforeAll(async () => {
    const gateway = await createGatewayComponent({ auth: authService })
    app = gateway.app
    httpServer = gateway.httpServer
    redis = gateway.redis
  })

  afterAll(async () => app.close())
  beforeEach(() => jestApi.clearAllMocks())

  it('serves the versioned Gateway root route', async () => {
    await request(httpServer).get('/api/v1').expect(200, 'Hello World!')
  })

  it('checks Auth Service availability', async () => {
    const response = await request(httpServer)
      .get('/api/v1/auth/check')
      .set('x-request-id', '12D7066C-8E91-4C84-953A-291267FDB0A6')
      .expect('x-request-id', '12d7066c-8e91-4c84-953a-291267fdb0a6')
      .expect(200, { service: 'auth-service', status: 'ok' })
    const [input, metadata] = authService.check.mock.calls[0]
    expect(input).toEqual({})
    expect(readRequestId(metadata)).toBe(response.headers['x-request-id'])
  })

  it('registers a normalized customer and validates input', async () => {
    await request(httpServer)
      .post('/api/v1/auth/register')
      .send({ email: ' USER@Example.com ', password: 'password1', name: ' Test User ' })
      .expect(201, authUser)
    expect(authService.register.mock.calls[0][0]).toEqual({
      email: 'user@example.com',
      password: 'password1',
      name: 'Test User'
    })

    await request(httpServer)
      .post('/api/v1/auth/register')
      .send({ email: 'invalid', password: 'short', name: 'T' })
      .expect(400)
    expect(authService.register).toHaveBeenCalledTimes(1)
  })

  it('logs in, forwards the user agent, and stores the refresh token only in a cookie', async () => {
    const response = await request(httpServer)
      .post('/api/v1/auth/login')
      .set('User-Agent', 'mocked-browser')
      .send({ email: ' USER@Example.com ', password: 'password1' })
      .expect(200, { user: authUser, accessToken: 'access-login', expiresIn: 900 })

    expect(authService.login.mock.calls[0][0]).toEqual({
      email: 'user@example.com',
      password: 'password1',
      userAgent: 'mocked-browser'
    })
    expect(readSetCookie(response)).toContain('refresh_token=refresh-login')
    expect(readSetCookie(response)).toContain('HttpOnly')
    expect(readSetCookie(response)).toContain('SameSite=Strict')
    expect(readSetCookie(response)).toContain('Path=/api/v1/auth')
    expect(readSetCookie(response)).toContain('Max-Age=2592000')
    expect(readSetCookie(response)).not.toContain('Secure')
    expect(response.body).not.toHaveProperty('refreshToken')
  })

  it('rotates the refresh cookie and rejects a missing cookie', async () => {
    const response = await request(httpServer)
      .post('/api/v1/auth/refresh')
      .set('Cookie', 'refresh_token=refresh-login')
      .expect(200, { accessToken: 'access-refreshed', expiresIn: 900 })

    expect(authService.refresh.mock.calls[0][0]).toEqual({ refreshToken: 'refresh-login' })
    expect(readSetCookie(response)).toContain('refresh_token=refresh-rotated')

    await request(httpServer).post('/api/v1/auth/refresh').expect(401)
    expect(authService.refresh).toHaveBeenCalledTimes(1)

    authService.refresh.mockImplementationOnce(() =>
      throwError(() => ({ code: status.UNAUTHENTICATED, details: 'Refresh session is invalid' }))
    )
    const failedResponse = await request(httpServer)
      .post('/api/v1/auth/refresh')
      .set('Cookie', 'refresh_token=invalid')
      .expect(401)
    expect(readSetCookie(failedResponse)).toContain('refresh_token=;')
    expect(readSetCookie(failedResponse)).toContain('Path=/api/v1/auth')
  })

  it('logs out the refresh-token session and clears the cookie', async () => {
    const response = await request(httpServer)
      .post('/api/v1/auth/logout')
      .set('Cookie', 'refresh_token=refresh-login')
      .expect(200, { success: true })

    expect(authService.logout.mock.calls[0][0]).toEqual({ refreshToken: 'refresh-login' })
    expect(readSetCookie(response)).toContain('refresh_token=;')
  })

  it('returns the authenticated access-token identity', async () => {
    const authorization = authorizationFor(UserRole.Customer, customerId, authUser.email)
    await request(httpServer)
      .get('/api/v1/auth/me')
      .set('Authorization', authorization)
      .expect(200, { id: customerId, email: authUser.email, role: UserRole.Customer })
    await request(httpServer).get('/api/v1/auth/me').expect(401)
  })

  it('rejects expired, incorrectly scoped, malformed, and incorrectly signed access tokens', async () => {
    const { privateKey } = generateKeyPairSync('ec', {
      namedCurve: 'P-256',
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' }
    })
    const invalidAuthorizations = [
      authorizationFor(UserRole.Customer, customerId, authUser.email, {
        expiresAt: Math.floor(Date.now() / 1000) - 1
      }),
      authorizationFor(UserRole.Customer, customerId, authUser.email, { issuer: 'wrong-issuer' }),
      authorizationFor(UserRole.Customer, customerId, authUser.email, { audience: 'wrong-audience' }),
      authorizationFor(UserRole.Customer, customerId, authUser.email, {
        privateKey: Buffer.from(privateKey).toString('base64')
      }),
      'Bearer malformed-token'
    ]

    for (const authorization of invalidAuthorizations) {
      await request(httpServer).get('/api/v1/auth/me').set('Authorization', authorization).expect(401)
    }
  })

  it('updates the authenticated user and forwards bearer metadata', async () => {
    const authorization = authorizationFor(UserRole.Customer, customerId, authUser.email)
    await request(httpServer)
      .patch('/api/v1/auth/me')
      .set('Authorization', authorization)
      .send({ email: ' UPDATED@Example.com ', name: ' Updated User ' })
      .expect(200, { ...authUser, email: 'updated@example.com', name: 'Updated User' })

    const [input, metadata] = authService.updateUser.mock.calls[0]
    expect(input).toEqual({ email: 'updated@example.com', name: 'Updated User' })
    expect(readAuthorization(metadata)).toBe(authorization)
  })

  it('updates the password, forwards bearer metadata, and clears the refresh cookie', async () => {
    const authorization = authorizationFor(UserRole.Customer, customerId, authUser.email)
    const response = await request(httpServer)
      .patch('/api/v1/auth/me/password')
      .set('Authorization', authorization)
      .set('Cookie', 'refresh_token=refresh-login')
      .send({ currentPassword: 'password1', newPassword: 'new-password1' })
      .expect(200, { success: true })

    const [input, metadata] = authService.updatePassword.mock.calls[0]
    expect(input).toEqual({ currentPassword: 'password1', newPassword: 'new-password1' })
    expect(readAuthorization(metadata)).toBe(authorization)
    expect(readSetCookie(response)).toContain('refresh_token=;')
    expect(readSetCookie(response)).toContain('Path=/api/v1/auth')
  })

  it('maps Auth gRPC failures to stable HTTP responses', async () => {
    const mappings = [
      [status.INVALID_ARGUMENT, 400],
      [status.UNAUTHENTICATED, 401],
      [status.NOT_FOUND, 404],
      [status.ALREADY_EXISTS, 409],
      [status.UNAVAILABLE, 503],
      [status.UNKNOWN, 500]
    ] as const

    for (const [grpcStatus, httpStatus] of mappings) {
      authService.register.mockImplementationOnce(() =>
        throwError(() => ({ code: grpcStatus, details: 'Controlled downstream failure' }))
      )
      await request(httpServer)
        .post('/api/v1/auth/register')
        .send({ email: 'user@example.com', password: 'password1', name: 'Test User' })
        .expect(httpStatus)
    }
  })

  it('returns 429 without invoking Auth when the throttling boundary reports a block', async () => {
    redis.queueResult([101, 60, 1, 60])

    await request(httpServer).get('/api/v1/auth/check').expect(429)

    expect(authService.check).not.toHaveBeenCalled()
  })
})

function mockedResponse<T>(value: T) {
  return jestApi.fn((...arguments_: unknown[]) => {
    void arguments_
    return of(value)
  })
}
