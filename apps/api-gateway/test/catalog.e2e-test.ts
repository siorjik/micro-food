import type { INestApplication, INestMicroservice } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { Redis } from 'ioredis'
import { Pool } from 'pg'
import request from 'supertest'
import type { App } from 'supertest/types'
import { createAuthService } from '../../auth-service/src/app.factory'
import { createCatalogService } from '../../catalog-service/src/app.factory'
import { createOrderService } from '../../order-service/src/app.factory'
import { createApiGateway } from '../src/app.factory'

describe('Catalog API', () => {
  let authService: INestMicroservice
  let catalogService: INestMicroservice
  let orderService: INestMicroservice
  let apiGateway: INestApplication
  let httpServer: App
  let database: Pool
  let redis: Redis

  beforeAll(async () => {
    database = new Pool({ connectionString: process.env.DATABASE_URL })
    redis = new Redis(process.env.REDIS_URL!)
    await Promise.all([clearDatabase(database), redis.flushdb()])

    authService = await createAuthService()
    catalogService = await createCatalogService()
    orderService = await createOrderService()
    await Promise.all([authService.listen(), catalogService.listen(), orderService.listen()])

    apiGateway = await createApiGateway()
    await apiGateway.init()
    httpServer = apiGateway.getHttpServer() as App
  })

  afterAll(async () => {
    await apiGateway.close()
    await Promise.all([authService.close(), catalogService.close(), orderService.close()])
    await Promise.all([clearDatabase(database), redis.flushdb()])
    await Promise.all([database.end(), redis.quit()])
  })

  it('requires authentication for catalog and order requests', async () => {
    await request(httpServer).get('/api/v1/catalog/menu').expect(401)
    await request(httpServer).post('/api/v1/orders').send({ items: [] }).expect(401)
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
})

async function clearDatabase(database: Pool): Promise<void> {
  await database.query(
    'TRUNCATE TABLE orders.order_items, orders.orders, catalog.menu_items, catalog.categories, auth.sessions, auth.users CASCADE'
  )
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
