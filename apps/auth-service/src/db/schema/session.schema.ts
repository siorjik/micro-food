import { index, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { authSchema, users } from './user.schema'

export const sessions = authSchema.table(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),

    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),

    refreshTokenHash: varchar('refresh_token_hash', {
      length: 64
    })
      .notNull()
      .unique(),

    userAgent: varchar('user_agent', {
      length: 500
    }),

    expiresAt: timestamp('expires_at', {
      withTimezone: true
    }).notNull(),

    revokedAt: timestamp('revoked_at', {
      withTimezone: true
    }),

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
  },
  (table) => [index('sessions_user_id_idx').on(table.userId), index('sessions_expires_at_idx').on(table.expiresAt)]
)

export type Session = typeof sessions.$inferSelect
export type NewSession = typeof sessions.$inferInsert
