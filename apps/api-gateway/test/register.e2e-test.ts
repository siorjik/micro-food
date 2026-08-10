import type { INestApplication, INestMicroservice } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { Redis } from 'ioredis'
import request from 'supertest'
import type { App } from 'supertest/types'
import { createAuthService } from '../../auth-service/src/app.factory'
import { createApiGateway } from '../src/app.factory'

describe('POST /api/v1/auth/register', () => {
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

  it('registers a customer', async () => {
    const email = `register-${randomUUID()}@example.com`

    const response = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({ email: `  ${email.toUpperCase()}  `, password: 'password1', name: '  Test User  ' })
      .expect(201)

    const body: unknown = JSON.parse(response.text)

    expect(body).toMatchObject({
      email,
      name: 'Test User',
      role: 'customer'
    })
    expect(isRecord(body) && typeof body.id === 'string').toBe(true)
    expect(isRecord(body) && typeof body.createdAt === 'string').toBe(true)
    expect(body).not.toHaveProperty('password')
    expect(body).not.toHaveProperty('passwordHash')

    const result = await database.query<{ password_hash: string }>(
      'SELECT password_hash FROM auth.users WHERE email = $1',
      [email]
    )

    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]?.password_hash).toMatch(/^\$argon2/)
    expect(result.rows[0]?.password_hash).not.toBe('password1')
  })

  it('rejects invalid registration data', async () => {
    const response = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-email', password: 'short', name: 'T' })
      .expect(400)

    const body: unknown = JSON.parse(response.text)

    expect(body).toMatchObject({
      error: 'Bad Request',
      statusCode: 400
    })
    expect(isRecord(body) && Array.isArray(body.message)).toBe(true)
  })

  it('returns conflict when the email already exists', async () => {
    const registration = {
      email: `duplicate-${randomUUID()}@example.com`,
      password: 'password1',
      name: 'Test User'
    }

    await request(httpServer).post('/api/v1/auth/register').send(registration).expect(201)

    const response = await request(httpServer).post('/api/v1/auth/register').send(registration).expect(409)

    const body: unknown = JSON.parse(response.text)

    expect(body).toEqual({
      message: 'A user with this email already exists',
      error: 'Conflict',
      statusCode: 409
    })
  })
})

async function clearDatabase(database: Pool): Promise<void> {
  await database.query('TRUNCATE TABLE auth.sessions, auth.users RESTART IDENTITY CASCADE')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
