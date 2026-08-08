import { timestamp, uuid, varchar, pgSchema } from 'drizzle-orm/pg-core'

export const authSchema = pgSchema('auth')

export const userRoleEnum = authSchema.enum('user_role', ['customer', 'admin', 'kitchen'])

export const users = authSchema.table('users', {
  id: uuid('id').defaultRandom().primaryKey(),

  email: varchar('email', {
    length: 100
  })
    .notNull()
    .unique(),

  name: varchar('name', {
    length: 100
  }).notNull(),

  passwordHash: varchar('password_hash', {
    length: 255
  }).notNull(),

  role: userRoleEnum('role').notNull().default('customer'),

  createdAt: timestamp('created_at', {
    withTimezone: true
  })
    .notNull()
    .defaultNow(),

  updatedAt: timestamp('updated_at', {
    withTimezone: true
  })
    .notNull()
    .defaultNow()
})

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
export type UserRole = User['role']
