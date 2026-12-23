import { BOT_STATE, type BotState } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { GroupOfBots, RunnerBotPosition, RunnerBotRecord, RunnerStore } from '../application/runner-store.js'

const stateOf = (state: string): BotState => (state === BOT_STATE.Paused ? BOT_STATE.Paused : BOT_STATE.Active)

export class PrismaRunnerStore implements RunnerStore {
  constructor(private readonly database: Database) {}

  async groups(): Promise<readonly GroupOfBots[]> {
    const rows = await this.database.bot.groupBy({
      by: ['runnerGroup', 'state'],
      where: { deletedAt: null },
      _count: { _all: true }
    })
    const groups = new Map<string, { active: number; paused: number }>()
    for (const { runnerGroup, state, _count } of rows) {
      const counts = groups.get(runnerGroup) ?? { active: 0, paused: 0 }
      if (stateOf(state) === BOT_STATE.Paused) counts.paused += _count._all
      else counts.active += _count._all
      groups.set(runnerGroup, counts)
    }
    return [...groups].map(([group, counts]) => ({ group, ...counts }))
  }

  async botsOf(group: string, after: RunnerBotPosition | null, size: number): Promise<readonly RunnerBotRecord[]> {
    const rows = await this.database.bot.findMany({
      where: {
        deletedAt: null,
        runnerGroup: group,
        ...(after !== null && {
          OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }]
        })
      },
      select: { id: true, name: true, state: true, userId: true, createdAt: true, user: { select: { email: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: size
    })
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      state: stateOf(row.state),
      ownerId: row.userId,
      ownerEmail: row.user.email,
      createdAt: row.createdAt
    }))
  }
}
