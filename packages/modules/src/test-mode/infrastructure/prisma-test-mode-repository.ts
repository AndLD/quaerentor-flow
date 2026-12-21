import { TEST_POST_STATE, type SetupStep, type TestPostState } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { TestModeRepository, TestPostRecord, TestPostRepository } from '../application/test-mode-repository.js'

export class PrismaTestModeRepository implements TestModeRepository, TestPostRepository {
  constructor(private readonly database: Database) {}

  async markSetup(userId: string, step: SetupStep, at: Date): Promise<void> {
    // The primary key keeps the first time alone, of two presses at once too
    await this.database.setupMark.createMany({ data: [{ userId, step, at }], skipDuplicates: true })
  }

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

  async claimSend(runId: string, at: Date, chatJoinedAt: Date, staleBefore: Date): Promise<number | null> {
    const data = { state: TEST_POST_STATE.Sending, at }
    const created = await this.database.testPostSend.createMany({ data: { runId, ...data }, skipDuplicates: true })
    if (created.count > 0) return 0
    const open = [
      { state: TEST_POST_STATE.Failed },
      { state: TEST_POST_STATE.Sending, at: { lt: staleBefore } },
      { state: TEST_POST_STATE.Sent, at: { lt: chatJoinedAt } }
    ]
    // A chat joined since has got nothing of it
    const anew = await this.database.testPostSend.updateMany({
      where: { runId, at: { lt: chatJoinedAt }, OR: open },
      data: { ...data, sentMessages: 0 }
    })
    if (anew.count > 0) return 0
    const taken = await this.database.testPostSend.updateMany({ where: { runId, OR: open }, data })
    if (taken.count === 0) return null
    const row = await this.database.testPostSend.findUniqueOrThrow({ where: { runId } })
    return row.sentMessages
  }

  async sentUpTo(runId: string, messages: number, at: Date): Promise<void> {
    await this.database.testPostSend.updateMany({ where: { runId }, data: { sentMessages: messages, at } })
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

  async isClosed(userId: string): Promise<boolean> {
    return (await this.database.testClosure.count({ where: { userId } })) > 0
  }

  async forgetAddressesBefore(before: Date): Promise<void> {
    await this.database.testRunAddress.deleteMany({ where: { at: { lte: before } } })
  }

  async isWaiting(userId: string): Promise<boolean> {
    return (await this.database.testWait.count({ where: { userId } })) > 0
  }
}

/** Whether an admin closed the test mode for a user, for who else spends a key of the service (21.9). */
export const testModeClosures = (database: Database): { isClosed(userId: string): Promise<boolean> } =>
  new PrismaTestModeRepository(database)
