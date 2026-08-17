import 'dotenv/config'
import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './src/db/schema/*.schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  migrations: {
    schema: 'orders',
    table: '__drizzle_migrations'
  },
  dbCredentials: {
    url: process.env.DATABASE_URL!
  }
})
