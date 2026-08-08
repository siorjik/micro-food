import { type NodePgDatabase, drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema'

export type Database = NodePgDatabase<typeof schema>

export function createDatabase(pool: Pool): Database {
  return drizzle(pool, { schema })
}
