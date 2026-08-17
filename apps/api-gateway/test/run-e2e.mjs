import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { config } from 'dotenv'
import pg from 'pg'

const workspaceRoot = new URL('../../../', import.meta.url)

config({ path: fileURLToPath(new URL('apps/auth-service/.env', workspaceRoot)), quiet: true })

const databaseUrl =
  process.env.E2E_DATABASE_URL ??
  createTestDatabaseUrl(process.env.DATABASE_URL ?? 'postgresql://localhost:5432/postgres')
const redisUrl = process.env.E2E_REDIS_URL ?? 'redis://localhost:6379/15'
const authGrpcUrl = process.env.E2E_AUTH_GRPC_URL ?? 'localhost:55051'
const catalogGrpcUrl = process.env.E2E_CATALOG_GRPC_URL ?? 'localhost:55052'
const orderGrpcUrl = process.env.E2E_ORDER_GRPC_URL ?? 'localhost:55053'

assertTestDatabase(databaseUrl)
assertTestRedisDatabase(redisUrl)
await ensureDatabaseExists(databaseUrl)

const testEnvironment = {
  ...process.env,
  E2E_DATABASE_URL: databaseUrl,
  E2E_REDIS_URL: redisUrl,
  E2E_AUTH_GRPC_URL: authGrpcUrl,
  E2E_CATALOG_GRPC_URL: catalogGrpcUrl,
  E2E_ORDER_GRPC_URL: orderGrpcUrl
}

runPnpm(['build'], testEnvironment)
runPnpm(['--filter', '@food/auth-service', 'db:migrate'], {
  ...testEnvironment,
  DATABASE_URL: databaseUrl
})
runPnpm(['--filter', '@food/catalog-service', 'db:migrate'], {
  ...testEnvironment,
  DATABASE_URL: databaseUrl
})
runPnpm(['--filter', '@food/order-service', 'db:migrate'], {
  ...testEnvironment,
  DATABASE_URL: databaseUrl
})
runPnpm(['--filter', '@food/api-gateway', 'test:e2e'], testEnvironment)

async function ensureDatabaseExists(connectionString) {
  const targetUrl = new URL(connectionString)
  const databaseName = targetUrl.pathname.slice(1)
  const targetPool = new pg.Pool({ connectionString })

  try {
    await targetPool.query('SELECT 1')
    return
  } catch (error) {
    if (!isMissingDatabaseError(error)) {
      throw error
    }
  } finally {
    await targetPool.end()
  }

  const adminUrl = new URL(targetUrl)
  adminUrl.pathname = '/postgres'
  const adminPool = new pg.Pool({ connectionString: adminUrl.toString() })

  try {
    const existingDatabase = await adminPool.query('SELECT 1 FROM pg_database WHERE datname = $1', [databaseName])

    if (existingDatabase.rowCount === 0) {
      await adminPool.query(`CREATE DATABASE ${quoteIdentifier(databaseName)}`)
      console.log(`Created E2E database ${databaseName}`)
    }
  } finally {
    await adminPool.end()
  }
}

function runPnpm(arguments_, environment) {
  const executable = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
  const result = spawnSync(executable, arguments_, {
    cwd: workspaceRoot,
    env: environment,
    stdio: 'inherit'
  })

  if (result.error) {
    throw result.error
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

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

function isMissingDatabaseError(error) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '3D000'
}

function quoteIdentifier(identifier) {
  return `"${identifier.replaceAll('"', '""')}"`
}

function createTestDatabaseUrl(connectionString) {
  const url = new URL(connectionString)
  url.pathname = '/micro_food_e2e'

  return url.toString()
}
