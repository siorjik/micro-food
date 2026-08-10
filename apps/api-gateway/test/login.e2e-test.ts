import type { INestApplication, INestMicroservice } from '@nestjs/common'
import { createHash, randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { Redis } from 'ioredis'
import request from 'supertest'
import type { App } from 'supertest/types'
import { createAuthService } from '../../auth-service/src/app.factory'
import { createApiGateway } from '../src/app.factory'

describe('POST /api/v1/auth/login', () => {
  let authService: INestMicroservice
  let apiGateway: INestApplication
  let httpServer: App
  let database: Pool
  let redis: Redis

  beforeAll(async () => {
    database = new Pool({ connectionString: process.env.DATABASE_URL })
    redis = new Redis(process.env.REDIS_URL!)

    await Promise.all([clearDatabase(database), redis.flushdb()])

    authService = await createAuthService()
    await authService.listen()

    apiGateway = await createApiGateway()
    await apiGateway.init()
    httpServer = apiGateway.getHttpServer() as App
  })

  afterAll(async () => {
    await apiGateway.close()
    await authService.close()
    await Promise.all([clearDatabase(database), redis.flushdb()])
    await Promise.all([database.end(), redis.quit()])
  })

  it('logs in a registered customer and creates a refresh session', async () => {
    const email = `login-${randomUUID()}@example.com`
    const password = 'password1'
    const userAgent = 'micro-food-e2e'

    const registrationResponse = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({ email, password, name: 'Login User' })
      .expect(201)
    const registeredUser: unknown = JSON.parse(registrationResponse.text)

    const response = await request(httpServer)
      .post('/api/v1/auth/login')
      .set('User-Agent', userAgent)
      .send({ email: `  ${email.toUpperCase()}  `, password })
      .expect(200)
    const body: unknown = JSON.parse(response.text)

    expect(body).toMatchObject({
      user: registeredUser,
      expiresIn: 900
    })
    expect(isRecord(body) && typeof body.accessToken === 'string' && body.accessToken.split('.')).toHaveLength(3)
    expect(body).not.toHaveProperty('refreshToken')
    expect(body).not.toHaveProperty('refreshTokenExpiresIn')

    const cookies: unknown = response.headers['set-cookie']
    expect(Array.isArray(cookies)).toBe(true)
    const refreshCookie = Array.isArray(cookies)
      ? cookies.find((cookie): cookie is string => typeof cookie === 'string' && cookie.startsWith('refresh_token='))
      : undefined

    expect(refreshCookie).toContain('HttpOnly')
    expect(refreshCookie).toContain('SameSite=Strict')
    expect(refreshCookie).toContain('Path=/api/v1/auth')

    const refreshToken = refreshCookie?.split(';')[0]?.slice('refresh_token='.length)
    expect(refreshToken).toBeTruthy()

    const session = await database.query<{
      refresh_token_hash: string
      user_agent: string | null
      revoked_at: Date | null
      expires_at: Date
    }>(
      `SELECT s.refresh_token_hash, s.user_agent, s.revoked_at, s.expires_at
       FROM auth.sessions s
       JOIN auth.users u ON u.id = s.user_id
       WHERE u.email = $1`,
      [email]
    )

    expect(session.rows).toHaveLength(1)
    expect(session.rows[0]).toMatchObject({
      refresh_token_hash: createHash('sha256').update(refreshToken!).digest('hex'),
      user_agent: userAgent,
      revoked_at: null
    })
    expect(session.rows[0].expires_at.getTime()).toBeGreaterThan(Date.now())
  })

  it('rejects invalid credentials without creating a session', async () => {
    const email = `invalid-login-${randomUUID()}@example.com`

    await request(httpServer)
      .post('/api/v1/auth/register')
      .send({ email, password: 'password1', name: 'Login User' })
      .expect(201)

    const response = await request(httpServer)
      .post('/api/v1/auth/login')
      .send({ email, password: 'wrong-password' })
      .expect(401)

    expect(JSON.parse(response.text)).toEqual({
      message: 'Invalid email or password',
      error: 'Unauthorized',
      statusCode: 401
    })

    const session = await database.query(
      `SELECT s.id
       FROM auth.sessions s
       JOIN auth.users u ON u.id = s.user_id
       WHERE u.email = $1`,
      [email]
    )
    expect(session.rows).toHaveLength(0)
  })

  it('rejects invalid login data', async () => {
    const response = await request(httpServer)
      .post('/api/v1/auth/login')
      .send({ email: 'not-an-email', password: '' })
      .expect(400)

    const body: unknown = JSON.parse(response.text)

    expect(body).toMatchObject({
      error: 'Bad Request',
      statusCode: 400
    })
    expect(isRecord(body) && Array.isArray(body.message)).toBe(true)
  })
})

async function clearDatabase(database: Pool): Promise<void> {
  await database.query('TRUNCATE TABLE auth.sessions, auth.users RESTART IDENTITY CASCADE')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
