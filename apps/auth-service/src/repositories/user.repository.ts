import { Inject, Injectable } from '@nestjs/common'
import { eq } from 'drizzle-orm'
import { DATABASE_CONNECTION, type Database } from '../db'
import { type NewUser, type User, users } from '../db/schema'

export type CreateUserInput = Pick<NewUser, 'email' | 'name' | 'passwordHash'>
export type CreatedUser = Pick<User, 'id' | 'email' | 'name' | 'role' | 'createdAt'>
export type PublicUser = CreatedUser
export type UpdateUserInput = Partial<Pick<NewUser, 'email' | 'name'>>

@Injectable()
export class UserRepository {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Database) {}

  async create(input: CreateUserInput): Promise<CreatedUser | undefined> {
    const [user] = await this.db.insert(users).values(input).onConflictDoNothing({ target: users.email }).returning({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      createdAt: users.createdAt
    })

    return user
  }

  async findByEmail(email: string): Promise<User | undefined> {
    const [user] = await this.db.select().from(users).where(eq(users.email, email)).limit(1)

    return user
  }

  async findById(id: string): Promise<User | undefined> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id)).limit(1)

    return user
  }

  async update(id: string, input: UpdateUserInput): Promise<PublicUser | undefined> {
    const [user] = await this.db.update(users).set(input).where(eq(users.id, id)).returning({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      createdAt: users.createdAt
    })

    return user
  }

  async updatePassword(id: string, passwordHash: string): Promise<boolean> {
    const [user] = await this.db.update(users).set({ passwordHash }).where(eq(users.id, id)).returning({ id: users.id })

    return Boolean(user)
  }
}
