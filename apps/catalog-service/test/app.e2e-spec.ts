import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import type { App } from 'supertest/types'
import { createCatalogService } from '../src/app.factory'

describe('Catalog service (e2e)', () => {
  let app: INestApplication<App>

  beforeEach(async () => {
    app = (await createCatalogService()) as INestApplication<App>
    await app.init()
  })

  afterEach(async () => {
    await app.close()
  })

  it('GET /', () => {
    return request(app.getHttpServer()).get('/').expect(200).expect('catalog-service')
  })
})
