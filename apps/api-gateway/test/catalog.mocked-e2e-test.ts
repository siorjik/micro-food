import type { INestApplication } from '@nestjs/common'
import { UserRole } from '@food/contracts/roles'
import { randomUUID } from 'node:crypto'
import { of } from 'rxjs'
import request from 'supertest'
import type { App } from 'supertest/types'
import { authorizationFor, createMockedGateway, readAuthorization } from './gateway-mocked-test.helpers'

const jestApi = (import.meta as ImportMeta & { jest: typeof jest }).jest
const now = '2026-08-24T12:00:00.000Z'
const categoryId = randomUUID()
const menuItemId = randomUUID()
const secondMenuItemId = randomUUID()
const menuItem = {
  id: menuItemId,
  categoryId,
  name: 'Margherita Pizza',
  description: 'Tomato, mozzarella, and basil',
  price: '12.50',
  isAvailable: true,
  createdAt: now,
  updatedAt: now
}
const category = {
  id: categoryId,
  name: 'Main Courses',
  description: 'Primary dishes',
  createdAt: now,
  updatedAt: now,
  menuItems: [menuItem]
}
const catalogService = {
  createCategory: mockedResponse(category),
  createMenuItem: mockedResponse(menuItem),
  getMenu: mockedResponse({ categories: [category] }),
  getMenuItemsByIds: mockedResponse({ menuItems: [menuItem] }),
  getMenuItemById: mockedResponse(menuItem)
}

describe('Gateway Catalog API with mocked infrastructure', () => {
  let app: INestApplication
  let httpServer: App

  beforeAll(async () => {
    const gateway = await createMockedGateway({ catalog: catalogService })
    app = gateway.app
    httpServer = gateway.httpServer
  })

  afterAll(async () => app.close())
  beforeEach(() => jestApi.clearAllMocks())

  it('creates a category for an authorized role and rejects a customer role', async () => {
    const adminAuthorization = authorizationFor(UserRole.Admin)
    await request(httpServer)
      .post('/api/v1/catalog/categories')
      .set('Authorization', adminAuthorization)
      .send({ name: ' Main Courses ', description: ' Primary dishes ' })
      .expect(201, category)

    const [input, metadata] = catalogService.createCategory.mock.calls[0]
    expect(input).toEqual({ name: 'Main Courses', description: 'Primary dishes' })
    expect(readAuthorization(metadata)).toBe(adminAuthorization)

    await request(httpServer)
      .post('/api/v1/catalog/categories')
      .set('Authorization', authorizationFor(UserRole.Customer))
      .send({ name: 'Desserts' })
      .expect(403)
    expect(catalogService.createCategory).toHaveBeenCalledTimes(1)
  })

  it('creates a menu item for a kitchen role', async () => {
    const kitchenAuthorization = authorizationFor(UserRole.Kitchen)
    await request(httpServer)
      .post('/api/v1/catalog/menu-items')
      .set('Authorization', kitchenAuthorization)
      .send({
        categoryId,
        name: ' Margherita Pizza ',
        description: ' Tomato, mozzarella, and basil ',
        price: '12.50',
        isAvailable: true
      })
      .expect(201, menuItem)

    const [input, metadata] = catalogService.createMenuItem.mock.calls[0]
    expect(input).toEqual({
      categoryId,
      name: 'Margherita Pizza',
      description: 'Tomato, mozzarella, and basil',
      price: '12.50',
      isAvailable: true
    })
    expect(readAuthorization(metadata)).toBe(kitchenAuthorization)
  })

  it('returns the authenticated menu', async () => {
    const authorization = authorizationFor(UserRole.Customer)
    await request(httpServer)
      .get('/api/v1/catalog/menu')
      .set('Authorization', authorization)
      .expect(200, { categories: [category] })

    const [input, metadata] = catalogService.getMenu.mock.calls[0]
    expect(input).toEqual({})
    expect(readAuthorization(metadata)).toBe(authorization)
  })

  it('returns multiple menu items from repeated UUID query parameters', async () => {
    const authorization = authorizationFor(UserRole.Customer)
    await request(httpServer)
      .get('/api/v1/catalog/menu-items')
      .query({ ids: [menuItemId, secondMenuItemId] })
      .set('Authorization', authorization)
      .expect(200, { menuItems: [menuItem] })

    const [input, metadata] = catalogService.getMenuItemsByIds.mock.calls[0]
    expect(input).toEqual({ ids: [menuItemId, secondMenuItemId] })
    expect(readAuthorization(metadata)).toBe(authorization)
  })

  it('returns one menu item by UUID and protects Catalog routes', async () => {
    const authorization = authorizationFor(UserRole.Customer)
    await request(httpServer)
      .get(`/api/v1/catalog/menu-items/${menuItemId}`)
      .set('Authorization', authorization)
      .expect(200, menuItem)

    const [input, metadata] = catalogService.getMenuItemById.mock.calls[0]
    expect(input).toEqual({ id: menuItemId })
    expect(readAuthorization(metadata)).toBe(authorization)
    await request(httpServer).get(`/api/v1/catalog/menu-items/${menuItemId}`).expect(401)
  })
})

function mockedResponse<T>(value: T) {
  return jestApi.fn((...arguments_: unknown[]) => {
    void arguments_
    return of(value)
  })
}
