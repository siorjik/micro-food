import type { INestApplication } from '@nestjs/common'
import { Test, type TestingModule } from '@nestjs/testing'
import type { Pool } from 'pg'
import request from 'supertest'
import type { App } from 'supertest/types'
import { AppModule } from '../src/app.module'
import { DATABASE_CONNECTION, DATABASE_POOL } from '../src/db/database.constants'

describe('Catalog service (e2e)', () => {
  let app: INestApplication<App>

  beforeEach(async () => {
    const databasePool = {
      end: jest.fn().mockResolvedValue(undefined)
    } as unknown as Pool
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(databasePool)
      .overrideProvider(DATABASE_CONNECTION)
      .useValue({})
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()
  })

  afterEach(async () => {
    await app.close()
  })

  it('GET /', () => {
    return request(app.getHttpServer()).get('/').expect(200).expect('catalog-service')
  })
})
