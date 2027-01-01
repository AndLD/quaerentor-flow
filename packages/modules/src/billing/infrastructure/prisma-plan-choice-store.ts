import {
  BOT_STATE,
  PAUSE_REASON,
  planChoiceLimitsSchema,
  type SavePlanChoice,
  savePlanChoiceSchema
} from '@quaerentor/contracts'
import { USER_ACCESS } from '../../accounts/index.js'
import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import { maskEmail } from '../../bot-invitations/application/mask-email.js'
import type { PlanChoiceChange, PlanChoiceStore, StoredPlanChoice } from '../application/plan-choices.js'
import type { BotStanding, ChoiceBot, ChoiceLimits, ChoiceTopic } from '../application/plan-choice-rules.js'

const REST_KIND = { Topic: 'topic', Item: 'fixed_item' } as const

/** Whose bots the service puts in or out of order: a blocked account, or one that is being deleted, is left as it is until it is back. */
const ACTIVE_USER = { access: USER_ACCESS.Active, deletion: null } as const

type ChoiceRow = Prisma.PlanChoiceGetPayload<object>

const choiceLimitsOf = (value: unknown): ChoiceLimits | null => {
  const parsed = planChoiceLimitsSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

const storedOf = (row: ChoiceRow): StoredPlanChoice => {
  const chosen = savePlanChoiceSchema.safeParse(row.chosen)
  return {
    userId: row.userId,
    fromPlan: row.fromPlan,
    toPlan: row.toPlan,
    shrunkAt: row.shrunkAt,
    appliedAt: row.appliedAt,
    chosenAt: row.chosenAt,
    chosen: chosen.success ? chosen.data : null,
    chosenLimits: choiceLimitsOf(row.chosenLimits)
  }
}

const standingOf = (state: string, reason: string | null): BotStanding => {
  if (state === BOT_STATE.Active) return 'active'
  if (reason === PAUSE_REASON.Plan) return 'resting'
  return reason === null || reason === PAUSE_REASON.User ? 'paused' : 'other'
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/** The topics of a stored configuration, read loosely: a configuration that a later version cannot read still tells its topics, and none when it tells none. */
function topicsOf(configuration: unknown): readonly ChoiceTopic[] {
  const topics =
    isRecord(configuration) && Array.isArray(configuration.topics) ? (configuration.topics as unknown[]) : []
  return topics.filter(isRecord).flatMap((topic) => {
    if (typeof topic.id !== 'string') return []
    const fixed = Array.isArray(topic.fixedItems) ? (topic.fixedItems as unknown[]).filter(isRecord) : []
    return [
      {
        id: topic.id,
        name: typeof topic.name === 'string' ? topic.name : topic.id,
        items: fixed.flatMap((item) =>
          typeof item.id === 'string'
            ? [{ id: item.id, label: typeof item.text === 'string' ? item.text : item.id }]
            : []
        )
      }
    ]
  })
}

/** The store of what a user keeps when their plan shrinks (task 17.9), over the tables of the bots, their guests and `plan_choices` / `plan_rests`. */
export class PrismaPlanChoiceStore implements PlanChoiceStore {
  constructor(private readonly database: Database) {}

  async find(userId: string): Promise<StoredPlanChoice | null> {
    const row = await this.database.planChoice.findUnique({ where: { userId } })
    return row === null ? null : storedOf(row)
  }

  async unapplied(most: number): Promise<readonly StoredPlanChoice[]> {
    const rows = await this.database.planChoice.findMany({
      where: { appliedAt: null, user: ACTIVE_USER },
      orderBy: [{ shrunkAt: 'asc' }, { userId: 'asc' }],
      take: most
    })
    return rows.map(storedOf)
  }

  async applied(after: string | null, most: number): Promise<readonly StoredPlanChoice[]> {
    const rows = await this.database.planChoice.findMany({
      where: { appliedAt: { not: null }, user: ACTIVE_USER, ...(after !== null && { userId: { gt: after } }) },
      orderBy: { userId: 'asc' },
      take: most
    })
    return rows.map(storedOf)
  }

  async bots(userId: string): Promise<readonly ChoiceBot[]> {
    const rows = await this.database.bot.findMany({
      where: { userId, deletedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        createdAt: true,
        state: true,
        pauseReason: true,
        versions: { orderBy: { version: 'desc' }, take: 1, select: { configuration: true } },
        planRests: { select: { kind: true, ref: true } },
        guests: {
          orderBy: [{ keepFirst: 'desc' }, { createdAt: 'asc' }, { userId: 'asc' }],
          select: {
            userId: true,
            keepFirst: true,
            restsSince: true,
            user: { select: { name: true, email: true } }
          }
        }
      }
    })
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      createdAt: row.createdAt,
      standing: standingOf(row.state, row.pauseReason),
      topics: topicsOf(row.versions[0]?.configuration),
      guests: row.guests.map(({ userId: guestId, keepFirst, restsSince, user }) => ({
        userId: guestId,
        label: user.name?.trim() || (user.email === null ? '—' : maskEmail(user.email)),
        keepFirst,
        resting: restsSince !== null
      })),
      restedTopics: row.planRests.filter(({ kind }) => kind === REST_KIND.Topic).map(({ ref }) => ref),
      restedItems: row.planRests.filter(({ kind }) => kind === REST_KIND.Item).map(({ ref }) => ref)
    }))
  }

  async change(userId: string, change: PlanChoiceChange): Promise<void> {
    const { at } = change
    await this.database.$transaction(async (transaction) => {
      // The user's row first, as the other writers of a user's bots do (record 0002, rule 1)
      await transaction.$queryRaw`select id from users where id = ${userId}::uuid for update`
      // Only what is still as it was read: a bot that its user paused or resumed meanwhile is left as they made it
      await transaction.bot.updateMany({
        where: { id: { in: [...change.pause] }, userId, deletedAt: null, state: BOT_STATE.Active },
        data: { state: BOT_STATE.Paused, pauseReason: PAUSE_REASON.Plan, updatedAt: at }
      })
      await transaction.bot.updateMany({
        where: {
          id: { in: [...change.resume] },
          userId,
          deletedAt: null,
          state: BOT_STATE.Paused,
          pauseReason: PAUSE_REASON.Plan
        },
        data: { state: BOT_STATE.Active, pauseReason: null, updatedAt: at }
      })
      for (const { botId, topics, items } of change.rests) {
        const wanted = [
          ...topics.map((ref) => ({ kind: REST_KIND.Topic, ref })),
          ...items.map((ref) => ({ kind: REST_KIND.Item, ref }))
        ]
        const own = await transaction.bot.count({ where: { id: botId, userId, deletedAt: null } })
        if (own === 0) continue
        await transaction.planRest.deleteMany({
          where: { botId, NOT: wanted.length === 0 ? undefined : { OR: wanted } }
        })
        await transaction.planRest.createMany({
          data: wanted.map(({ kind, ref }) => ({ botId, kind, ref, since: at })),
          skipDuplicates: true
        })
      }
      for (const { botId, keep } of change.guests) {
        await transaction.botGuest.updateMany({
          where: { botId, bot: { userId }, userId: { in: [...keep] } },
          data: { keepFirst: true }
        })
        await transaction.botGuest.updateMany({
          where: { botId, bot: { userId }, userId: { notIn: [...keep] } },
          data: { keepFirst: false }
        })
      }
    })
  }

  async markApplied(userId: string, shrunkAt: Date, at: Date): Promise<void> {
    await this.database.planChoice.updateMany({ where: { userId, shrunkAt }, data: { appliedAt: at } })
  }

  async saveChoice(userId: string, chosen: SavePlanChoice, limits: ChoiceLimits, at: Date): Promise<void> {
    await this.database.planChoice.updateMany({
      where: { userId },
      data: { chosen, chosenLimits: { ...limits }, chosenAt: at }
    })
  }

  async close(userId: string, shrunkAt: Date): Promise<void> {
    await this.database.$transaction(async (transaction) => {
      const { count } = await transaction.planChoice.deleteMany({ where: { userId, shrunkAt } })
      // What the owner chose of the guests is the choice's: the next shrink starts from the oldest again
      if (count > 0)
        await transaction.botGuest.updateMany({
          where: { bot: { userId }, keepFirst: true },
          data: { keepFirst: false }
        })
    })
  }
}
