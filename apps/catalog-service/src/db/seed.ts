import 'dotenv/config'
import { Pool } from 'pg'
import { createDatabase } from './database'
import { categories, type NewCategory } from './schema'

const categorySeeds: NewCategory[] = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    name: 'Starters',
    description: 'Small dishes served before the main course.'
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    name: 'Main Courses',
    description: 'Primary dishes and complete meals.'
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    name: 'Desserts',
    description: 'Sweet dishes served after a meal.'
  },
  {
    id: '10000000-0000-4000-8000-000000000004',
    name: 'Drinks',
    description: 'Hot and cold beverages.'
  }
]

async function seed(): Promise<void> {
  const connectionString = process.env.DATABASE_URL

  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required')
  }

  const pool = new Pool({ connectionString })
  const db = createDatabase(pool)

  try {
    await db.insert(categories).values(categorySeeds).onConflictDoNothing({ target: categories.id })
    console.log(`Catalog seed complete: ${categorySeeds.length} categories available`)
  } finally {
    await pool.end()
  }
}

void seed()
