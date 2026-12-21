import type { Database } from '../../database/index.js'
import type { TestModeRepository } from '../application/test-mode-repository.js'

export class PrismaTestModeRepository implements TestModeRepository {
  constructor(private readonly database: Database) {}

  async residenceOf(userId: string): Promise<boolean | null> {
    const answer = await this.database.testResidenceAnswer.findUnique({ where: { userId }, select: { outside: true } })
    return answer?.outside ?? null
  }

  async saveResidence(userId: string, outside: boolean, at: Date): Promise<void> {
    const data = { outside, answeredAt: at }
    await this.database.testResidenceAnswer.upsert({ where: { userId }, create: { userId, ...data }, update: data })
  }

  async isWaiting(userId: string): Promise<boolean> {
    return (await this.database.testWait.count({ where: { userId } })) > 0
  }
}
