import 'dotenv/config'
import { Pool } from 'pg'
import { createDatabase } from './database'
import { categories, menuItems, type NewCategory, type NewMenuItem } from './schema'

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

const menuItemSeeds: NewMenuItem[] = [
  {
    id: '20000000-0000-4000-8000-000000000001',
    categoryId: '10000000-0000-4000-8000-000000000001',
    name: 'Bruschetta',
    description: 'Toasted bread with tomatoes, garlic, basil, and olive oil.',
    price: '7.50'
  },
  {
    id: '20000000-0000-4000-8000-000000000002',
    categoryId: '10000000-0000-4000-8000-000000000001',
    name: 'Garlic Bread',
    description: 'Oven-baked bread with garlic butter and herbs.',
    price: '5.00'
  },
  {
    id: '20000000-0000-4000-8000-000000000003',
    categoryId: '10000000-0000-4000-8000-000000000002',
    name: 'Margherita Pizza',
    description: 'Tomato sauce, mozzarella, and fresh basil.',
    price: '12.50'
  },
  {
    id: '20000000-0000-4000-8000-000000000004',
    categoryId: '10000000-0000-4000-8000-000000000002',
    name: 'Grilled Chicken',
    description: 'Herb-marinated chicken served with seasonal vegetables.',
    price: '15.00'
  },
  {
    id: '20000000-0000-4000-8000-000000000005',
    categoryId: '10000000-0000-4000-8000-000000000003',
    name: 'Cheesecake',
    description: 'Classic baked cheesecake with berry sauce.',
    price: '6.50'
  },
  {
    id: '20000000-0000-4000-8000-000000000006',
    categoryId: '10000000-0000-4000-8000-000000000004',
    name: 'Homemade Lemonade',
    description: 'Fresh lemon juice, sparkling water, and mint.',
    price: '4.00'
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
    await db.transaction(async (transaction) => {
      await transaction.insert(categories).values(categorySeeds).onConflictDoNothing({ target: categories.id })
      await transaction.insert(menuItems).values(menuItemSeeds).onConflictDoNothing({ target: menuItems.id })
    })

    console.log(
      `Catalog seed complete: ${categorySeeds.length} categories and ${menuItemSeeds.length} menu items available`
    )
  } finally {
    await pool.end()
  }
}

void seed()
