import { randomUUID } from 'node:crypto'
import { type Database, userIdsOfEmail } from '../../database/index.js'
import type { IdentifiedPerson } from '../application/identity-provider.js'
import type { UserChange, UserRepository } from '../application/user-repository.js'
import { admissionOf } from '../domain/sign-up.js'
import { USER_ACCESS, USER_DEFAULTS, type User, type UserAccess } from '../domain/user.js'
import { PrismaSignUpSettings } from './prisma-sign-up-settings.js'

/** What a user's row is read with: when its erasure is due, from the deletion it has (task 12.18). */
export const WITH_ERASURE = { deletion: { select: { eraseAt: true } } } as const

/** The columns of a user's row that the domain's user holds, with its deletion. */
type UserRow = Omit<User, 'access' | 'eraseAt'> & {
  readonly access: string
  readonly deletion: { readonly eraseAt: Date } | null
}

const accessOf = (access: string): UserAccess =>
  access === USER_ACCESS.Waiting || access === USER_ACCESS.Blocked ? access : USER_ACCESS.Active

/** A row of the users as the domain's user: the provider's id stays in the store. */
export const userOfRow = ({
  id,
  email,
  name,
  avatarKey,
  language,
  timeZone,
  access,
  googleOff,
  onboardingDone,
  tourDone,
  deletion,
  createdAt
}: UserRow): User => ({
  id,
  email,
  name,
  avatarKey,
  language,
  timeZone,
  access: accessOf(access),
  googleOff,
  onboardingDone,
  tourDone,
  eraseAt: deletion === null ? null : deletion.eraseAt,
  createdAt
})

/** The lock that makes the new accounts one at a time, so that two first sign-ins never both pass the cap (record 0002, rule 1). */
const NEW_ACCOUNTS_LOCK = 1_216

/** What follows a new account: told after its record is committed. */
export type Joined = (user: User) => Promise<void>

export class PrismaUserRepository implements UserRepository {
  constructor(
    private readonly database: Database,
    private readonly joined: Joined = () => Promise.resolve(),
    /** Whether a person new here may be made a user: not while the legal pages are unpublished (task 14.5). */
    private readonly opensNewAccounts: () => boolean = () => true
  ) {}

  async ensure(person: IdentifiedPerson, at: Date): Promise<User | null> {
    const { subject, email, language, googleOnly, emailConfirmed } = person
    const known = await this.database.user.findUnique({ where: { subject } })
    if (known !== null) {
      return userOfRow(
        await this.database.user.update({ where: { subject }, data: { email, emailConfirmed }, include: WITH_ERASURE })
      )
    }
    const added: User[] = []
    const user = await this.database.$transaction(async (transaction) => {
      await transaction.$executeRaw`select pg_advisory_xact_lock(${NEW_ACCOUNTS_LOCK})`
      const made = await transaction.user.findUnique({ where: { subject }, include: WITH_ERASURE })
      if (made !== null) return userOfRow(made)
      const moved = await this.moveToPassword(transaction, person)
      if (moved !== null) return moved
      if (!this.opensNewAccounts()) return null
      const switches = await new PrismaSignUpSettings(transaction).switches()
      const access = admissionOf(switches, await transaction.user.count({ where: { access: USER_ACCESS.Active } }))
      if (access === null) return null
      const row = await transaction.user.create({
        data: {
          id: randomUUID(),
          subject,
          email,
          emailConfirmed,
          ...USER_DEFAULTS,
          ...(language !== null && { language }),
          access,
          googleOnly,
          createdAt: at
        },
        include: WITH_ERASURE
      })
      // What they accepted at the sign-up is theirs from now on, but only for the person who signed up with that email and a password: a sign-up
      // proves nothing until the email is confirmed, and a Google sign-in is not the one the box was ticked in
      if (emailConfirmed && !googleOnly) {
        await transaction.legalAcceptance.updateMany({
          where: { email: email.toLowerCase(), userId: null },
          data: { userId: row.id }
        })
      }
      const created = userOfRow(row)
      added.push(created)
      return created
    })
    // Told once the record is committed, so that whoever is told can read it
    for (const account of added) await this.joined(account)
    return user
  }

  /**
   * The record that only Google signed in, pointed to the identity with a password of the same confirmed email. No other record is ever
   * taken by its email: one whose user has a password is theirs, even when its email here is behind the provider's.
   */
  private async moveToPassword(
    transaction: Pick<Database, 'user' | '$queryRaw'>,
    { subject, email, emailConfirmed, googleOnly }: IdentifiedPerson
  ): Promise<User | null> {
    if (googleOnly || !emailConfirmed) return null
    const held = await transaction.user.findFirst({
      where: { id: { in: await userIdsOfEmail(transaction, email) }, googleOnly: true },
      orderBy: { createdAt: 'asc' }
    })
    if (held === null) return null
    return userOfRow(
      await transaction.user.update({
        where: { id: held.id },
        data: { subject, email, googleOnly: false, formerSubject: held.subject },
        include: WITH_ERASURE
      })
    )
  }

  async holderOf(subject: string): Promise<string | null> {
    const row = await this.database.user.findUnique({ where: { subject }, select: { id: true } })
    return row === null ? null : row.id
  }

  async isFormer(subject: string): Promise<boolean> {
    return (await this.database.user.count({ where: { formerSubject: subject } })) > 0
  }

  async change(id: string, change: UserChange): Promise<User> {
    return userOfRow(await this.database.user.update({ where: { id }, data: change, include: WITH_ERASURE }))
  }

  async recordAuthenticator(id: string, authenticator: boolean): Promise<void> {
    await this.database.user.update({ where: { id }, data: { authenticator } })
  }

  async approve(id: string): Promise<User | null> {
    const { count } = await this.database.user.updateMany({
      where: { id, access: USER_ACCESS.Waiting },
      data: { access: USER_ACCESS.Active }
    })
    return count === 0
      ? null
      : userOfRow(await this.database.user.findUniqueOrThrow({ where: { id }, include: WITH_ERASURE }))
  }

  async findByEmail(email: string): Promise<User[]> {
    const rows = await this.database.user.findMany({
      where: { id: { in: await userIdsOfEmail(this.database, email) } },
      include: WITH_ERASURE
    })
    return rows.map(userOfRow)
  }

  activeCount(): Promise<number> {
    return this.database.user.count({ where: { access: USER_ACCESS.Active } })
  }

  async waiting(): Promise<User[]> {
    const rows = await this.database.user.findMany({
      where: { access: USER_ACCESS.Waiting },
      orderBy: { createdAt: 'asc' },
      include: WITH_ERASURE
    })
    return rows.map(userOfRow)
  }
}
