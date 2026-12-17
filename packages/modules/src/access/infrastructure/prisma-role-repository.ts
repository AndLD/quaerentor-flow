import type { Database } from '../../database/index.js'
import {
  type RoleDraft,
  type RoleRepository,
  ROLE_WRITE_FAILURE,
  type RoleWriteFailure
} from '../application/role-repository.js'
import { type AccessRole as Role, isPermission } from '../application/permissions.js'
import type { Admin } from '../domain/role.js'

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

const adminOf = ({ id, email, name, roles }: UserRow): Admin => ({
  id,
  email,
  name,
  roles: roles.map(({ role }) => role)
})

/** Whether the store refused a write for a unique value another row has (PostgreSQL's unique violation, by Prisma's code). */
const isNameTaken = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'

/** Whether the store found no row to change (Prisma's code). */
const isMissing = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2025'

/** Ends the transaction of a revoke that took a role from its last holder, which rolls it back. */
class LastHolder extends Error {}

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

  async update(id: string, { name, permissions }: RoleDraft): Promise<Role | RoleWriteFailure> {
    try {
      return roleOf(
        await this.database.role.update({
          // The built-in role is never written, whoever asks
          where: { id, builtIn: false },
          data: { name, permissions: [...permissions] },
          select: ROLE_FIELDS
        })
      )
    } catch (error) {
      if (isNameTaken(error)) return ROLE_WRITE_FAILURE.NameTaken
      if (isMissing(error)) return ROLE_WRITE_FAILURE.NotFound
      throw error
    }
  }

  async delete(id: string): Promise<boolean> {
    const { count } = await this.database.role.deleteMany({ where: { id, builtIn: false } })
    return count === 1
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
      where: { email: { equals: email, mode: 'insensitive' } },
      select: ADMIN_FIELDS,
      take: 2
    })
    return rows.map(adminOf)
  }

  async grant(userId: string, roleId: string, by: string | null, at: Date): Promise<void> {
    await this.database.userRole.upsert({
      where: { userId_roleId: { userId, roleId } },
      create: { userId, roleId, grantedBy: by, grantedAt: at },
      update: {}
    })
  }

  async revoke(userId: string, roleId: string, keepOne: boolean): Promise<boolean> {
    return this.database
      .$transaction(async (transaction) => {
        await transaction.$queryRaw`select id from roles where id = ${roleId}::uuid for update`
        const { count } = await transaction.userRole.deleteMany({ where: { userId, roleId } })
        // Taken from its last holder: undone with the transaction
        if (keepOne && count > 0 && (await transaction.userRole.count({ where: { roleId } })) === 0) {
          throw new LastHolder()
        }
        return true
      })
      .catch((error: unknown) => {
        if (error instanceof LastHolder) return false
        throw error
      })
  }
}
