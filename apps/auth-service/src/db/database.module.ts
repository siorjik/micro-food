import { Inject, Module, type OnApplicationShutdown } from '@nestjs/common'
import { Pool } from 'pg'
import { DATABASE_CONNECTION, DATABASE_POOL } from './database.constants'
import { createDatabase } from './database'

@Module({
  providers: [
    {
      provide: DATABASE_POOL,
      useFactory: () => {
        const connectionString = process.env.DATABASE_URL

        if (!connectionString) {
          throw new Error('DATABASE_URL environment variable is required')
        }

        return new Pool({ connectionString })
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
  }
}
