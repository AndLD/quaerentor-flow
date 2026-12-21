import { USER_ACCESS } from '../../accounts/index.js'
import { RUN_STATE, UNPUBLISHED_TRIGGERS } from '@quaerentor/kernel'
import { z } from 'zod'
import type { Database } from '../../database/index.js'
import type { DashboardStore, RunsSince } from '../application/dashboard-store.js'

/** The part of a run's stages the dashboard reads: what each stage said when it failed. */
const stagesSchema = z.record(z.string(), z.object({ error: z.string().optional() }))

const failedStates = [RUN_STATE.Failed, RUN_STATE.NotDelivered]

function errorOf(stages: unknown): string | null {
  const read = stagesSchema.safeParse(stages)
  return read.success ? (Object.values(read.data).find(({ error }) => error !== undefined)?.error ?? null) : null
}

export class PrismaDashboardStore implements DashboardStore {
  constructor(private readonly database: Database) {}

  async runsSince(since: Date, size: number): Promise<RunsSince> {
    const made = { createdAt: { gte: since }, trigger: { notIn: [...UNPUBLISHED_TRIGGERS] } }
    const [total, failed, newest] = await Promise.all([
      this.database.run.count({ where: made }),
      this.database.run.count({ where: { ...made, state: { in: failedStates } } }),
      this.database.run.findMany({
        where: { ...made, state: { in: failedStates } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: size,
        select: {
          id: true,
          botId: true,
          state: true,
          stages: true,
          createdAt: true,
          bot: { select: { name: true } },
          user: { select: { email: true } }
        }
      })
    ])
    return {
      total,
      failed,
      failures: newest.map((run) => ({
        runId: run.id,
        botId: run.botId,
        botName: run.bot.name,
        ownerEmail: run.user.email,
        state: run.state === RUN_STATE.Failed ? RUN_STATE.Failed : RUN_STATE.NotDelivered,
        error: errorOf(run.stages),
        at: run.createdAt
      }))
    }
  }

  async runnerGroups(): Promise<readonly string[]> {
    const bots = await this.database.bot.findMany({
      where: { deletedAt: null },
      distinct: ['runnerGroup'],
      select: { runnerGroup: true }
    })
    return bots.map((bot) => bot.runnerGroup)
  }

  async userCapReached(): Promise<boolean> {
    const settings = await this.database.signUpSettings.findUnique({ where: { id: 1 }, select: { cap: true } })
    const cap = settings?.cap ?? null
    return cap !== null && (await this.database.user.count({ where: { access: USER_ACCESS.Active } })) >= cap
  }

  async emailRates(since: Date): Promise<{ sent: number; bounced: number; complained: number }> {
    const count = (status?: string): Promise<number> =>
      this.database.emailLog.count({ where: { at: { gte: since }, ...(status !== undefined && { status }) } })
    const [sent, bounced, complained] = await Promise.all([count(), count('bounced'), count('complained')])
    return { sent, bounced, complained }
  }

  async databaseBytes(): Promise<number> {
    const [{ size }] = await this.database.$queryRaw<
      [{ size: bigint }]
    >`SELECT pg_database_size(current_database()) AS size`
    return Number(size)
  }
}
