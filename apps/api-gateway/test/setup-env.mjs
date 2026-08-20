import { generateKeyPairSync } from 'node:crypto'

const databaseUrl = process.env.E2E_DATABASE_URL
const redisUrl = process.env.E2E_REDIS_URL ?? 'redis://localhost:6379/15'

if (!databaseUrl) {
  throw new Error('E2E_DATABASE_URL is required')
}

assertTestDatabase(databaseUrl)
assertTestRedisDatabase(redisUrl)

const { privateKey, publicKey } = generateKeyPairSync('ec', {
  namedCurve: 'P-256',
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' }
})

Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: databaseUrl,
  REDIS_URL: redisUrl,
  AUTH_GRPC_URL: process.env.E2E_AUTH_GRPC_URL ?? 'localhost:55051',
  CATALOG_GRPC_URL: process.env.E2E_CATALOG_GRPC_URL ?? 'localhost:55052',
  ORDER_GRPC_URL: process.env.E2E_ORDER_GRPC_URL ?? 'localhost:55053',
  PAYMENT_GRPC_URL: process.env.E2E_PAYMENT_GRPC_URL ?? 'localhost:55054',
  RABBITMQ_URL: process.env.E2E_RABBITMQ_URL ?? 'amqp://micro_food:micro_food@localhost:5672/micro_food_e2e',
  RABBITMQ_ENABLED: 'true',
  STRIPE_CURRENCY: 'usd',
  STRIPE_SECRET_KEY: 'sk_test_e2e',
  STRIPE_WEBHOOK_SECRET: 'whsec_micro_food_e2e',
  JWT_ACCESS_PRIVATE: Buffer.from(privateKey).toString('base64'),
  JWT_ACCESS_PUBLIC: Buffer.from(publicKey).toString('base64'),
  ACCESS_TOKEN_TTL_SECONDS: '900',
  REFRESH_TOKEN_TTL_SECONDS: '2592000',
  JWT_ISSUER: 'micro-food-auth-e2e',
  JWT_AUDIENCE: 'micro-food-api-e2e',
  COOKIE_DOMAIN: '',
  THROTTLE_TTL_MS: '60000',
  THROTTLE_LIMIT: '100',
  THROTTLE_BLOCK_DURATION_MS: '60000'
})

function assertTestDatabase(connectionString) {
  const databaseName = new URL(connectionString).pathname.slice(1).toLowerCase()

  if (!databaseName.includes('test') && !databaseName.includes('e2e')) {
    throw new Error('E2E_DATABASE_URL must target a database whose name contains "test" or "e2e"')
  }
}

function assertTestRedisDatabase(connectionString) {
  const databasePath = new URL(connectionString).pathname.slice(1)
  const databaseNumber = Number(databasePath)

  if (!Number.isSafeInteger(databaseNumber) || databaseNumber <= 0) {
    throw new Error('E2E_REDIS_URL must use a dedicated non-zero Redis database')
  }
}
