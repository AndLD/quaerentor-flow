import type { Database } from '../../database/index.js'
import type { SessionOfUser, SessionRepository, StoredSession } from '../application/session-repository.js'
import { userOfRow } from './prisma-user-repository.js'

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
    const row = await this.database.session.findUnique({ where: { secretDigest }, include: { user: true } })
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
}
