import { Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common'
import { Pool } from 'pg'
import { errorStack } from '@food/observability'
import { DATABASE_CONNECTION, DATABASE_POOL } from './database.constants'
import { createDatabase } from './database'

const logger = new Logger('Database')

@Module({
  providers: [
    {
      provide: DATABASE_POOL,
      useFactory: async (): Promise<Pool> => {
        const connectionString = process.env.DATABASE_URL

        if (!connectionString) {
          throw new Error('DATABASE_URL environment variable is required')
        }

        const endpoint = getDatabaseEndpoint(connectionString)
        logger.log(`Connecting to PostgreSQL at ${endpoint}`)

        const pool = new Pool({ connectionString })

        try {
          await pool.query('SELECT 1')
        } catch (error: unknown) {
          await pool.end()
          logger.error(`PostgreSQL connection failed at ${endpoint}`, errorStack(error))
          throw error
        }

        logger.log(`PostgreSQL connection established at ${endpoint}`)

        return pool
      }
    },
    {
      provide: DATABASE_CONNECTION,
      useFactory: createDatabase,
      inject: [DATABASE_POOL]
    }
  ],
  exports: [DATABASE_CONNECTION]
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end()
    logger.log('PostgreSQL connection closed')
  }
}

function getDatabaseEndpoint(connectionString: string): string {
  try {
    const parsedUrl = new URL(connectionString)
    const port = parsedUrl.port || '5432'
    const database = parsedUrl.pathname.replace(/^\//, '')

    return `${parsedUrl.hostname}:${port}/${database}`
  } catch {
    return 'configured endpoint'
  }
}
