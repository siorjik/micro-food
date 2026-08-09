import { Inject, Injectable } from '@nestjs/common'
import { and, eq, gt, isNull } from 'drizzle-orm'
import { DATABASE_CONNECTION, type Database } from '../db'
import { type NewSession, type Session, sessions } from '../db/schema'

export type CreateSessionInput = Pick<NewSession, 'id' | 'userId' | 'refreshTokenHash' | 'userAgent' | 'expiresAt'>

@Injectable()
export class SessionRepository {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Database) {}

  async create(input: CreateSessionInput): Promise<Session> {
    const [session] = await this.db.insert(sessions).values(input).returning()

    return session
  }

  async findById(id: string): Promise<Session | undefined> {
    const [session] = await this.db.select().from(sessions).where(eq(sessions.id, id)).limit(1)

    return session
  }

  async rotate(id: string, currentTokenHash: string, nextTokenHash: string): Promise<Session | undefined> {
    const [session] = await this.db
      .update(sessions)
      .set({ refreshTokenHash: nextTokenHash })
      .where(
        and(
          eq(sessions.id, id),
          eq(sessions.refreshTokenHash, currentTokenHash),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, new Date())
        )
      )
      .returning()

    return session
  }

  async revoke(id: string): Promise<boolean> {
    const [session] = await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.id, id), isNull(sessions.revokedAt)))
      .returning({ id: sessions.id })

    return Boolean(session)
  }

  async revokeAllByUserId(userId: string): Promise<number> {
    const revokedSessions = await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
      .returning({ id: sessions.id })

    return revokedSessions.length
  }
}
