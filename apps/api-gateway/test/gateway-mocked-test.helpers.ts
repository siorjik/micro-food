import type { INestApplication } from '@nestjs/common'
import { ValidationPipe, VersioningType } from '@nestjs/common'
import { Metadata } from '@grpc/grpc-js'
import type { ClientGrpc } from '@nestjs/microservices'
import { Test } from '@nestjs/testing'
import type { UserRole } from '@food/contracts/roles'
import { REDIS_CLIENT, type RedisClient } from '@food/redis'
import cookieParser from 'cookie-parser'
import { createSign, randomUUID } from 'node:crypto'
import type { App } from 'supertest/types'
import { AppModule } from '../src/app.module'
import { AUTH_GRPC_CLIENT } from '../src/auth/auth.constants'
import { CATALOG_GRPC_CLIENT } from '../src/catalog/catalog.constants'
import { KITCHEN_GRPC_CLIENT } from '../src/kitchen/kitchen.constants'
import { ORDER_GRPC_CLIENT } from '../src/order/order.constants'
import { PAYMENT_GRPC_CLIENT } from '../src/payment/payment.constants'
import { httpRequestLogger } from '../src/http-request-logger'

interface GatewayServiceMocks {
  auth?: object
  catalog?: object
  kitchen?: object
  order?: object
  payment?: object
}

export async function createMockedGateway(services: GatewayServiceMocks): Promise<{
  app: INestApplication
  httpServer: App
}> {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(REDIS_CLIENT)
    .useValue(fakeRedis)
    .overrideProvider(AUTH_GRPC_CLIENT)
    .useValue(fakeGrpcClient(services.auth ?? {}))
    .overrideProvider(CATALOG_GRPC_CLIENT)
    .useValue(fakeGrpcClient(services.catalog ?? {}))
    .overrideProvider(KITCHEN_GRPC_CLIENT)
    .useValue(fakeGrpcClient(services.kitchen ?? {}))
    .overrideProvider(ORDER_GRPC_CLIENT)
    .useValue(fakeGrpcClient(services.order ?? {}))
    .overrideProvider(PAYMENT_GRPC_CLIENT)
    .useValue(fakeGrpcClient(services.payment ?? {}))
    .compile()

  const app = module.createNestApplication({ rawBody: true })
  app.use(httpRequestLogger)
  app.use(cookieParser())
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' })
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }))
  app.setGlobalPrefix('/api')
  await app.init()

  return { app, httpServer: app.getHttpServer() as App }
}

export function authorizationFor(role: UserRole, id = randomUUID(), email = 'user@example.com'): string {
  return `Bearer ${createAccessToken(role, id, email)}`
}

export function readAuthorization(value: unknown): string | undefined {
  if (!(value instanceof Metadata)) return undefined
  const entries: unknown = value.get('authorization')
  return Array.isArray(entries) && typeof entries[0] === 'string' ? entries[0] : undefined
}

export function readRequestId(value: unknown): string | undefined {
  if (!(value instanceof Metadata)) return undefined
  const entries: unknown = value.get('x-request-id')
  return Array.isArray(entries) && typeof entries[0] === 'string' ? entries[0] : undefined
}

export function readSetCookie(response: { headers: Record<string, unknown> }): string {
  const header: unknown = response.headers['set-cookie']
  return Array.isArray(header) ? header.join('; ') : typeof header === 'string' ? header : ''
}

function createAccessToken(role: UserRole, id: string, email: string): string {
  const issuedAt = Math.floor(Date.now() / 1000)
  const header = encodeJson({ alg: 'ES256', typ: 'JWT' })
  const payload = encodeJson({
    sub: id,
    sid: randomUUID(),
    email,
    role,
    type: 'access',
    jti: randomUUID(),
    iat: issuedAt,
    exp: issuedAt + 900,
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

function fakeGrpcClient(service: object): ClientGrpc {
  return { getService: () => service } as unknown as ClientGrpc
}

const fakeRedis = {
  eval: () => Promise.resolve([1, 60, 0, 0]),
  quit: () => Promise.resolve('OK'),
  disconnect: () => undefined
} as unknown as RedisClient
