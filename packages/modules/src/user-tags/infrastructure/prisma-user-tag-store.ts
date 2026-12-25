import { userTagColourSchema } from '@quaerentor/contracts'
import { failed, type Result, succeeded } from '@quaerentor/kernel'
import { Prisma } from '../../generated/prisma/client.js'
import type { Database } from '../../database/index.js'
import {
  USER_TAG_REFUSAL,
  type StoredUserTag,
  type UserTagRefusal,
  type UserTagStore
} from '../application/user-tags.js'

const UNIQUE_VIOLATION = 'P2002'
const NOT_FOUND = 'P2025'
const FOREIGN_KEY = 'P2003'

const codeOf = (error: unknown): string | undefined =>
  error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined

interface Row {
  readonly id: string
  readonly title: string
  readonly titleKey: string
  readonly colour: string
  readonly createdAt: Date
  readonly updatedAt: Date
}

const tagOf = (row: Row): StoredUserTag => ({ ...row, colour: userTagColourSchema.parse(row.colour) })

/** The tags of users and who holds which, in the store. */
export class PrismaUserTagStore implements UserTagStore {
  constructor(private readonly database: Database) {}

  async list(): ReturnType<UserTagStore['list']> {
    const rows = await this.database.userTag.findMany({
      orderBy: [{ titleKey: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { users: true, reviewRules: true } } }
    })
    return rows.map(({ _count, ...row }) => ({ ...tagOf(row), users: _count.users, reviewRules: _count.reviewRules }))
  }

  async find(id: string): Promise<StoredUserTag | null> {
    const row = await this.database.userTag.findUnique({ where: { id } })
    return row && tagOf(row)
  }

  async create(tag: StoredUserTag): Promise<boolean> {
    try {
      await this.database.userTag.create({ data: tag })
      return true
    } catch (error) {
      if (codeOf(error) === UNIQUE_VIOLATION) return false
      throw error
    }
  }

  async update({ id, ...data }: Parameters<UserTagStore['update']>[0]): Promise<UserTagRefusal | null> {
    try {
      await this.database.userTag.update({ where: { id }, data })
      return null
    } catch (error) {
      if (codeOf(error) === UNIQUE_VIOLATION) return USER_TAG_REFUSAL.TitleTaken
      if (codeOf(error) === NOT_FOUND) return USER_TAG_REFUSAL.TagNotFound
      throw error
    }
  }

  async delete(id: string): Promise<Result<number, UserTagRefusal>> {
    try {
      return await this.database.$transaction(async (transaction) => {
        const users = await transaction.userTagAssignment.count({ where: { tagId: id } })
        const { count } = await transaction.userTag.deleteMany({ where: { id } })
        return count === 0 ? failed(USER_TAG_REFUSAL.TagNotFound) : succeeded(users)
      })
    } catch (error) {
      // A rule of the review names the tag: the key of its rows refuses the delete, also when the rule was saved a moment ago
      if (codeOf(error) === FOREIGN_KEY) return failed(USER_TAG_REFUSAL.InUse)
      throw error
    }
  }

  async tagsOf(userId: string): Promise<readonly StoredUserTag[]> {
    const rows = await this.database.userTag.findMany({
      where: { users: { some: { userId } } },
      orderBy: [{ titleKey: 'asc' }, { id: 'asc' }]
    })
    return rows.map(tagOf)
  }

  put(userId: string, tagId: string, at: Date): Promise<Result<boolean, UserTagRefusal>> {
    return this.database.$transaction(async (transaction) => {
      if ((await transaction.user.count({ where: { id: userId } })) === 0) return failed(USER_TAG_REFUSAL.UserNotFound)
      try {
        const { count } = await transaction.userTagAssignment.createMany({
          data: [{ userId, tagId, createdAt: at }],
          skipDuplicates: true
        })
        return succeeded(count > 0)
      } catch (error) {
        // The tag was deleted since the service looked
        if (codeOf(error) === FOREIGN_KEY) return failed(USER_TAG_REFUSAL.TagNotFound)
        throw error
      }
    })
  }

  take(userId: string, tagId: string): Promise<Result<boolean, UserTagRefusal>> {
    return this.database.$transaction(async (transaction) => {
      if ((await transaction.user.count({ where: { id: userId } })) === 0) return failed(USER_TAG_REFUSAL.UserNotFound)
      const { count } = await transaction.userTagAssignment.deleteMany({ where: { userId, tagId } })
      return succeeded(count > 0)
    })
  }
}
