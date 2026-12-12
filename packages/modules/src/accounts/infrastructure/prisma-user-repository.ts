import type { Database } from '../../database/index.js'
import type { UserRepository } from '../application/user-repository.js'
import { USER_DEFAULTS, type User } from '../domain/user.js'

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly database: Database) {}

  async ensure(id: string, at: Date): Promise<User> {
    const row = await this.database.user.upsert({
      where: { id },
      create: { id, ...USER_DEFAULTS, createdAt: at },
      update: {}
    })
    return { id: row.id, language: row.language, timeZone: row.timeZone, createdAt: row.createdAt }
  }
}
