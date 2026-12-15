import type { Database } from '../../database/index.js'
import type { SessionOfUser, SessionRepository, StoredSession } from '../application/session-repository.js'
import { userOfRow, WITH_ERASURE } from './prisma-user-repository.js'

export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly database: Database) {}

  async open(session: StoredSession): Promise<void> {
    await this.database.$transaction([
      this.database.session.deleteMany({
        where: { userId: session.userId, expiresAt: { lte: session.createdAt } }
      }),
      this.database.session.create({ data: session })
    ])
  }

  async find(secretDigest: string): Promise<SessionOfUser | null> {
    const row = await this.database.session.findUnique({
      where: { secretDigest },
      include: { user: { include: WITH_ERASURE } }
    })
    if (row === null) return null
    const { user, ...session } = row
    return { session, user: userOfRow(user), subject: user.subject }
  }

  async touch(
    id: string,
    change: Partial<Pick<StoredSession, 'accessToken' | 'refreshToken' | 'lastUsedAt'>>
  ): Promise<void> {
    await this.database.session.updateMany({ where: { id }, data: change })
  }

  async end(id: string): Promise<void> {
    await this.database.session.deleteMany({ where: { id } })
  }

  listOf(userId: string, now: Date): Promise<StoredSession[]> {
    return this.database.session.findMany({
      where: { userId, expiresAt: { gt: now } },
      orderBy: { lastUsedAt: 'desc' }
    })
  }

  async endOf(userId: string, ids?: readonly string[]): Promise<StoredSession[]> {
    const where = { userId, ...(ids !== undefined && { id: { in: [...ids] } }) }
    return this.database.$transaction(async (transaction) => {
      const ended = await transaction.session.findMany({ where })
      await transaction.session.deleteMany({ where: { id: { in: ended.map(({ id }) => id) } } })
      return ended
    })
  }

  async endOfEmail(email: string): Promise<StoredSession[]> {
    const users = await this.database.user.findMany({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true }
    })
    const ended = await Promise.all(users.map(({ id }) => this.endOf(id)))
    return ended.flat()
  }
}
