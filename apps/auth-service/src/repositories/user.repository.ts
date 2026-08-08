import { Inject, Injectable } from '@nestjs/common'
import { DATABASE_CONNECTION, type Database } from '../db'
import { type NewUser, type User, users } from '../db/schema'

export type CreateUserInput = Pick<NewUser, 'email' | 'name' | 'passwordHash'>
export type CreatedUser = Pick<User, 'id' | 'email' | 'name' | 'role' | 'createdAt'>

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
}
