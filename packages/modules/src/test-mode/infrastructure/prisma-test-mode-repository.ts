import { TEST_POST_STATE, type TestPostState } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { TestModeRepository, TestPostRecord, TestPostRepository } from '../application/test-mode-repository.js'

export class PrismaTestModeRepository implements TestModeRepository, TestPostRepository {
  constructor(private readonly database: Database) {}

  async residenceOf(userId: string): Promise<boolean | null> {
    const answer = await this.database.testResidenceAnswer.findUnique({ where: { userId }, select: { outside: true } })
    return answer?.outside ?? null
  }

  async saveResidence(userId: string, outside: boolean, at: Date): Promise<void> {
    const data = { outside, answeredAt: at }
    await this.database.testResidenceAnswer.upsert({ where: { userId }, create: { userId, ...data }, update: data })
  }

  async sendOf(runId: string): Promise<TestPostRecord | null> {
    const row = await this.database.testPostSend.findUnique({ where: { runId } })
    // Only this repository writes the column, from the typed constants
    return row && { state: row.state as TestPostState, at: row.at }
  }

  async claimSend(runId: string, at: Date, chatJoinedAt: Date, staleBefore: Date): Promise<boolean> {
    const data = { state: TEST_POST_STATE.Sending, at }
    const created = await this.database.testPostSend.createMany({ data: { runId, ...data }, skipDuplicates: true })
    if (created.count > 0) return true
    const { count } = await this.database.testPostSend.updateMany({
      where: {
        runId,
        OR: [
          { state: TEST_POST_STATE.Failed },
          { state: TEST_POST_STATE.Sending, at: { lt: staleBefore } },
          { state: TEST_POST_STATE.Sent, at: { lt: chatJoinedAt } }
        ]
      },
      data
    })
    return count > 0
  }

  async finishSend(runId: string, state: TestPostState, at: Date): Promise<void> {
    await this.database.testPostSend.updateMany({ where: { runId }, data: { state, at } })
  }

  async wait(userId: string, at: Date): Promise<void> {
    await this.database.testWait.upsert({ where: { userId }, create: { userId, askedAt: at }, update: {} })
  }

  waitingSince(before: Date, limit: number): Promise<{ userId: string; askedAt: Date }[]> {
    return this.database.testWait.findMany({
      where: { askedAt: { lte: before } },
      orderBy: { askedAt: 'asc' },
      take: limit
    })
  }

  async stopWaiting(userId: string): Promise<void> {
    await this.database.testWait.deleteMany({ where: { userId } })
  }

  async isWaiting(userId: string): Promise<boolean> {
    return (await this.database.testWait.count({ where: { userId } })) > 0
  }
}
