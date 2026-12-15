import { randomUUID } from 'node:crypto'
import type { Database } from '../../database/index.js'
import type { IdentifiedPerson } from '../application/identity-provider.js'
import type { UserChange, UserRepository } from '../application/user-repository.js'
import { USER_DEFAULTS, type User } from '../domain/user.js'

/** A row of the users as the domain's user: the provider's id stays in the store. */
export const userOfRow = ({ id, email, name, avatarKey, language, timeZone, createdAt }: User): User => ({
  id,
  email,
  name,
  avatarKey,
  language,
  timeZone,
  createdAt
})

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly database: Database) {}

  async ensure({ subject, email, language }: IdentifiedPerson, at: Date): Promise<User> {
    const row = await this.database.user.upsert({
      where: { subject },
      create: {
        id: randomUUID(),
        subject,
        email,
        ...USER_DEFAULTS,
        ...(language !== null && { language }),
        createdAt: at
      },
      update: { email }
    })
    return userOfRow(row)
  }

  async change(id: string, change: UserChange): Promise<User> {
    return userOfRow(await this.database.user.update({ where: { id }, data: change }))
  }
}
