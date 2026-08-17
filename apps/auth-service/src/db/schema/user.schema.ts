import { timestamp, uuid, varchar, pgSchema } from 'drizzle-orm/pg-core'
import { UserRole } from '@food/contracts/roles'

export const authSchema = pgSchema('auth')

export const userRoleEnum = authSchema.enum('user_role', [UserRole.Customer, UserRole.Admin, UserRole.Kitchen])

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

  role: userRoleEnum('role').notNull().default(UserRole.Customer),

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
