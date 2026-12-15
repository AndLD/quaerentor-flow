import { randomUUID } from 'node:crypto'
import { ACCOUNT_ACCESS, type AccountAccess } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { IdentifiedPerson } from '../application/identity-provider.js'
import type { UserChange, UserRepository } from '../application/user-repository.js'
import { admissionOf } from '../domain/sign-up.js'
import { USER_DEFAULTS, type User } from '../domain/user.js'
import { PrismaSignUpSettings } from './prisma-sign-up-settings.js'

/** The columns of a user's row that the domain's user holds. */
type UserRow = Omit<User, 'access'> & { readonly access: string }

const accessOf = (access: string): AccountAccess =>
  access === ACCOUNT_ACCESS.Waiting ? ACCOUNT_ACCESS.Waiting : ACCOUNT_ACCESS.Active

/** A row of the users as the domain's user: the provider's id stays in the store. */
export const userOfRow = ({ id, email, name, avatarKey, language, timeZone, access, createdAt }: UserRow): User => ({
  id,
  email,
  name,
  avatarKey,
  language,
  timeZone,
  access: accessOf(access),
  createdAt
})

/** The lock that makes the new accounts one at a time, so that two first sign-ins never both pass the cap (record 0002, rule 1). */
const NEW_ACCOUNTS_LOCK = 1_216

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly database: Database) {}

  async ensure({ subject, email, language }: IdentifiedPerson, at: Date): Promise<User | null> {
    const known = await this.database.user.findUnique({ where: { subject } })
    if (known !== null) return userOfRow(await this.database.user.update({ where: { subject }, data: { email } }))
    return this.database.$transaction(async (transaction) => {
      await transaction.$executeRaw`select pg_advisory_xact_lock(${NEW_ACCOUNTS_LOCK})`
      const made = await transaction.user.findUnique({ where: { subject } })
      if (made !== null) return userOfRow(made)
      const switches = await new PrismaSignUpSettings(transaction).switches()
      const access = admissionOf(switches, await transaction.user.count({ where: { access: ACCOUNT_ACCESS.Active } }))
      if (access === null) return null
      const row = await transaction.user.create({
        data: {
          id: randomUUID(),
          subject,
          email,
          ...USER_DEFAULTS,
          ...(language !== null && { language }),
          access,
          createdAt: at
        }
      })
      return userOfRow(row)
    })
  }

  async change(id: string, change: UserChange): Promise<User> {
    return userOfRow(await this.database.user.update({ where: { id }, data: change }))
  }

  async approve(id: string): Promise<User | null> {
    const { count } = await this.database.user.updateMany({
      where: { id, access: ACCOUNT_ACCESS.Waiting },
      data: { access: ACCOUNT_ACCESS.Active }
    })
    return count === 0 ? null : userOfRow(await this.database.user.findUniqueOrThrow({ where: { id } }))
  }

  async waiting(): Promise<User[]> {
    const rows = await this.database.user.findMany({
      where: { access: ACCOUNT_ACCESS.Waiting },
      orderBy: { createdAt: 'asc' }
    })
    return rows.map(userOfRow)
  }
}
