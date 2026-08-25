import type { INestApplication } from '@nestjs/common'
import { Metadata } from '@grpc/grpc-js'
import type { ClientGrpc } from '@nestjs/microservices'
import { Test } from '@nestjs/testing'
import type { UserRole } from '@food/contracts/roles'
import { REDIS_CLIENT, type RedisClient } from '@food/redis'
import { createSign, randomUUID } from 'node:crypto'
import type { App } from 'supertest/types'
import { AppModule } from '../src/app.module'
import { configureApiGateway } from '../src/app.factory'
import { AUTH_GRPC_CLIENT } from '../src/auth/auth.constants'
import { CATALOG_GRPC_CLIENT } from '../src/catalog/catalog.constants'
import { KITCHEN_GRPC_CLIENT } from '../src/kitchen/kitchen.constants'
import { ORDER_GRPC_CLIENT } from '../src/order/order.constants'
import { PAYMENT_GRPC_CLIENT } from '../src/payment/payment.constants'
interface GatewayBoundaryDoubles {
  auth?: object
  catalog?: object
  kitchen?: object
  order?: object
  payment?: object
}

type ThrottlingResult = [number, number, number, number]

export class ControllableRedisDouble {
  readonly evalCalls: unknown[][] = []
  private readonly queuedResults: Array<ThrottlingResult | Error> = []

  queueResult(result: ThrottlingResult | Error): void {
    this.queuedResults.push(result)
  }

  eval(...arguments_: unknown[]): Promise<ThrottlingResult> {
    this.evalCalls.push(arguments_)
    const result = this.queuedResults.shift() ?? [1, 60, 0, 0]

    if (result instanceof Error) return Promise.reject(result)

    return Promise.resolve(result)
  }

  quit(): Promise<string> {
    return Promise.resolve('OK')
  }

  disconnect(): void {}
}

export async function createGatewayComponent(services: GatewayBoundaryDoubles): Promise<{
  app: INestApplication
  httpServer: App
  redis: ControllableRedisDouble
}> {
  const redis = new ControllableRedisDouble()
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(REDIS_CLIENT)
    .useValue(redis as unknown as RedisClient)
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
  app.useLogger(false)
  configureApiGateway(app)
  await app.init()

  return { app, httpServer: app.getHttpServer() as App, redis }
}

interface AccessTokenOptions {
  audience?: string
  expiresAt?: number
  issuer?: string
  privateKey?: string
}

export function authorizationFor(
  role: UserRole,
  id = randomUUID(),
  email = 'user@example.com',
  options: AccessTokenOptions = {}
): string {
  return `Bearer ${createAccessToken(role, id, email, options)}`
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

function createAccessToken(role: UserRole, id: string, email: string, options: AccessTokenOptions): string {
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
    exp: options.expiresAt ?? issuedAt + 900,
    iss: options.issuer ?? process.env.JWT_ISSUER,
    aud: options.audience ?? process.env.JWT_AUDIENCE
  })
  const unsignedToken = `${header}.${payload}`
  const signature = createSign('SHA256')
    .update(unsignedToken)
    .sign({
      key: Buffer.from(options.privateKey ?? process.env.JWT_ACCESS_PRIVATE!, 'base64'),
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
