import {
  type BotConfiguration,
  DEFAULT_NEW_BOT_SEARCH,
  type NewBotSearch,
  newBotSearchSchema,
  type PlanLimits,
  GUESTS_PER_BOT,
  guestsPerBotSchema,
  planLimitsSchema,
  SENTENCE_LENGTH,
  scheduleSchema,
  sentenceLengthSchema
} from '@quaerentor/contracts'
import type { Database } from '../database/index.js'

/** The one row of the defaults an admin set (task 13.14). */
const ROW = 1

type Schedule = BotConfiguration['schedule']

/** What an admin set, each part as the contract has it; a part never set, or no longer fitting its form, is not here. */
export interface StoredDefaults {
  readonly schedule: Schedule | undefined
  /** The search services a new bot starts with that an admin set (28.7); not here before a first change. */
  readonly newBotSearch: NewBotSearch | undefined
  /** The limits of the plans an admin set, by the plan's id. */
  readonly planLimits: Readonly<Record<string, PlanLimits>>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The limits of a plan as stored: those saved before I-227 have no sentence length, which is read as the default 500. */
const storedPlanLimitsSchema = planLimitsSchema.extend({
  sentenceLength: sentenceLengthSchema.catch(SENTENCE_LENGTH.default),
  guestsPerBot: guestsPerBotSchema.catch(GUESTS_PER_BOT.default)
})

const planLimitsOf = (value: unknown): Record<string, PlanLimits> =>
  Object.fromEntries(
    Object.entries(isRecord(value) ? value : {}).flatMap(([plan, limits]): [string, PlanLimits][] => {
      const parsed = storedPlanLimitsSchema.safeParse(limits)
      return parsed.success ? [[plan, parsed.data]] : []
    })
  )

/** The defaults an admin set, read at each use so that a change applies at once. */
export async function readStoredDefaults(database: Database): Promise<StoredDefaults> {
  const row = await database.serviceDefaults.findUnique({ where: { id: ROW } })
  return {
    schedule: scheduleSchema.safeParse(row?.schedule).data,
    newBotSearch: newBotSearchSchema.safeParse(row?.newBotSearch).data,
    planLimits: planLimitsOf(row?.planLimits)
  }
}

/** The schedule a new bot starts with, as an admin set it; nothing before a first change. */
export const storedSchedule = (database: Database) => async (): Promise<Schedule | undefined> =>
  (await readStoredDefaults(database)).schedule

/** The search services a new bot starts with, as an admin set them; Google News on and Bing News off before a first change. */
export const storedNewBotSearch = (database: Database) => async (): Promise<NewBotSearch> =>
  (await readStoredDefaults(database)).newBotSearch ?? DEFAULT_NEW_BOT_SEARCH

/** The limits of a plan, as an admin set them; nothing for a plan they never set. */
export const storedPlanLimits =
  (database: Database) =>
  async (plan: string): Promise<PlanLimits | undefined> =>
    (await readStoredDefaults(database)).planLimits[plan]

export async function saveDefaultSchedule(database: Database, next: Schedule, at: Date): Promise<void> {
  await database.serviceDefaults.upsert({
    where: { id: ROW },
    create: { id: ROW, schedule: next, updatedAt: at },
    update: { schedule: next, updatedAt: at }
  })
}

export async function saveNewBotSearch(database: Database, next: NewBotSearch, at: Date): Promise<void> {
  await database.serviceDefaults.upsert({
    where: { id: ROW },
    create: { id: ROW, newBotSearch: next, updatedAt: at },
    update: { newBotSearch: next, updatedAt: at }
  })
}

/** Sets the limits of one plan and leaves the others as they are. */
export async function savePlanLimits(database: Database, plan: string, limits: PlanLimits, at: Date): Promise<void> {
  const planLimits = { ...(await readStoredDefaults(database)).planLimits, [plan]: limits }
  await database.serviceDefaults.upsert({
    where: { id: ROW },
    create: { id: ROW, planLimits, updatedAt: at },
    update: { planLimits, updatedAt: at }
  })
}
