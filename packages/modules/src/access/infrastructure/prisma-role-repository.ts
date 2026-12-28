import { PERMISSIONS, type Permission } from '@quaerentor/contracts'
import { type Database, userIdsOfEmail } from '../../database/index.js'
import {
  type RoleDraft,
  type RoleRepository,
  ROLE_WRITE_FAILURE,
  type RoleWriteFailure
} from '../application/role-repository.js'
import { type AccessRole as Role, isPermission } from '../application/permissions.js'
import { type Admin, holdsAll } from '../domain/role.js'

interface RoleRow {
  readonly id: string
  readonly name: string
  readonly permissions: string[]
  readonly builtIn: boolean
  readonly _count: { readonly holders: number }
}

interface UserRow {
  readonly id: string
  readonly email: string | null
  readonly name: string | null
  readonly authenticator: boolean
  readonly roles: readonly { readonly role: { readonly id: string; readonly name: string } }[]
}

const ROLE_FIELDS = {
  id: true,
  name: true,
  permissions: true,
  builtIn: true,
  _count: { select: { holders: true } }
} as const

const ADMIN_FIELDS = {
  id: true,
  email: true,
  name: true,
  authenticator: true,
  roles: { select: { role: { select: { id: true, name: true } } }, orderBy: { role: { name: 'asc' } } }
} as const

// A name the catalog no longer has gives nothing
const roleOf = ({ id, name, permissions, builtIn, _count }: RoleRow): Role => ({
  id,
  name,
  permissions: permissions.filter(isPermission),
  builtIn,
  holders: _count.holders
})

const adminOf = ({ id, email, name, authenticator, roles }: UserRow): Admin => ({
  id,
  email,
  name,
  authenticator,
  roles: roles.map(({ role }) => role)
})

/** Whether the store refused a write for a unique value another row has (PostgreSQL's unique violation, by Prisma's code). */
const isNameTaken = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'

/** Ends the transaction of a refused write, which rolls it back. */
class Refused extends Error {
  constructor(readonly failure: RoleWriteFailure) {
    super(failure)
  }
}

/** The client of a transaction of the store. */
type Transaction = Parameters<Parameters<Database['$transaction']>[0]>[0]

/** The role as its locked row has it. */
interface LockedRole {
  readonly built_in: boolean
  readonly permissions: string[]
}

export class PrismaRoleRepository implements RoleRepository {
  constructor(private readonly database: Database) {}

  async list(): Promise<readonly Role[]> {
    const rows = await this.database.role.findMany({
      select: ROLE_FIELDS,
      orderBy: [{ builtIn: 'desc' }, { name: 'asc' }]
    })
    return rows.map(roleOf)
  }

  async byId(id: string): Promise<Role | null> {
    const row = await this.database.role.findUnique({ where: { id }, select: ROLE_FIELDS })
    return row === null ? null : roleOf(row)
  }

  async rolesOf(userId: string): Promise<readonly Role[]> {
    const rows = await this.database.role.findMany({
      where: { holders: { some: { userId } } },
      select: ROLE_FIELDS,
      orderBy: { name: 'asc' }
    })
    return rows.map(roleOf)
  }

  async create(id: string, { name, permissions }: RoleDraft, at: Date): Promise<Role | RoleWriteFailure> {
    try {
      return roleOf(
        await this.database.role.create({
          data: { id, name, permissions: [...permissions], createdAt: at },
          select: ROLE_FIELDS
        })
      )
    } catch (error) {
      if (isNameTaken(error)) return ROLE_WRITE_FAILURE.NameTaken
      throw error
    }
  }

  async update(
    id: string,
    { name, permissions }: RoleDraft,
    within: readonly Permission[]
  ): Promise<Role | RoleWriteFailure> {
    return this.locked(id, within, async (transaction, role) => {
      // The built-in role is never written, whoever asks
      if (role.built_in) throw new Refused(ROLE_WRITE_FAILURE.NotFound)
      try {
        return roleOf(
          await transaction.role.update({
            where: { id },
            data: { name, permissions: [...permissions] },
            select: ROLE_FIELDS
          })
        )
      } catch (error) {
        if (isNameTaken(error)) throw new Refused(ROLE_WRITE_FAILURE.NameTaken)
        throw error
      }
    })
  }

  async delete(id: string, within: readonly Permission[]): Promise<true | RoleWriteFailure> {
    return this.locked(id, within, async (transaction, role) => {
      if (role.built_in) throw new Refused(ROLE_WRITE_FAILURE.NotFound)
      await transaction.role.delete({ where: { id } })
      return true as const
    })
  }

  async admins(): Promise<readonly Admin[]> {
    const rows = await this.database.user.findMany({
      where: { roles: { some: {} } },
      select: ADMIN_FIELDS,
      orderBy: { createdAt: 'asc' }
    })
    return rows.map(adminOf)
  }

  async admin(userId: string): Promise<Admin | null> {
    const row = await this.database.user.findUnique({ where: { id: userId }, select: ADMIN_FIELDS })
    return row === null ? null : adminOf(row)
  }

  async usersOf(email: string): Promise<readonly Admin[]> {
    const rows = await this.database.user.findMany({
      where: { id: { in: await userIdsOfEmail(this.database, email) } },
      select: ADMIN_FIELDS,
      take: 2
    })
    return rows.map(adminOf)
  }

  async grant(
    userId: string,
    roleId: string,
    by: string,
    at: Date,
    within: readonly Permission[]
  ): Promise<true | RoleWriteFailure> {
    return this.locked(roleId, within, async (transaction) => {
      await transaction.userRole.upsert({
        where: { userId_roleId: { userId, roleId } },
        create: { userId, roleId, grantedBy: by, grantedAt: at },
        update: {}
      })
      return true as const
    })
  }

  async grantFirst(userId: string, roleId: string, at: Date): Promise<boolean> {
    const done = await this.locked(roleId, PERMISSIONS, async (transaction) => {
      if ((await transaction.userRole.count({ where: { roleId } })) > 0) throw new Refused(ROLE_WRITE_FAILURE.NotHeld)
      await transaction.userRole.create({ data: { userId, roleId, grantedBy: null, grantedAt: at } })
      return true as const
    })
    return done === true
  }

  async revoke(userId: string, roleId: string, within: readonly Permission[]): Promise<true | RoleWriteFailure> {
    return this.locked(roleId, within, async (transaction, role) => {
      const { count } = await transaction.userRole.deleteMany({ where: { userId, roleId } })
      // Taken from its last holder: undone with the transaction
      if (role.built_in && count > 0 && (await transaction.userRole.count({ where: { roleId } })) === 0) {
        throw new Refused(ROLE_WRITE_FAILURE.LastHolder)
      }
      return true as const
    })
  }

  /**
   * Does a write of a role in one transaction that locks the role first, so that the check of the admin's permissions and the write see
   * the same role: refused when the role is gone, or gives a permission that `within` lacks by then.
   */
  private async locked<Value>(
    roleId: string,
    within: readonly Permission[],
    write: (transaction: Transaction, role: LockedRole) => Promise<Value>
  ): Promise<Value | RoleWriteFailure> {
    return this.database
      .$transaction(async (transaction) => {
        const [role] = await transaction.$queryRaw<LockedRole[]>`
          select built_in, permissions from roles where id = ${roleId}::uuid for update`
        if (role === undefined) throw new Refused(ROLE_WRITE_FAILURE.NotFound)
        if (!holdsAll(within, role.permissions.filter(isPermission))) throw new Refused(ROLE_WRITE_FAILURE.NotHeld)
        return write(transaction, role)
      })
      .catch((error: unknown) => {
        if (error instanceof Refused) return error.failure
        throw error
      })
  }
}
