import { generateKeyPairSync } from 'node:crypto'

const { privateKey, publicKey } = generateKeyPairSync('ec', {
  namedCurve: 'P-256',
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' }
})

Object.assign(process.env, {
  NODE_ENV: 'test',
  REDIS_URL: 'redis://mock.invalid:6379/15',
  JWT_ACCESS_PRIVATE: Buffer.from(privateKey).toString('base64'),
  JWT_ACCESS_PUBLIC: Buffer.from(publicKey).toString('base64'),
  JWT_ISSUER: 'micro-food-auth-component-test',
  JWT_AUDIENCE: 'micro-food-api-component-test',
  THROTTLE_TTL_MS: '60000',
  THROTTLE_LIMIT: '100',
  THROTTLE_BLOCK_DURATION_MS: '60000'
})
