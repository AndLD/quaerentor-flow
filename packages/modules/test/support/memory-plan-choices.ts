import type { SavePlanChoice } from '@quaerentor/contracts'
import type { PlanChoiceChange, PlanChoiceStore, StoredPlanChoice } from '../../src/billing/application/plan-choices.js'
import type { BotStanding, ChoiceBot, ChoiceLimits } from '../../src/billing/application/plan-choice-rules.js'

/** A bot of a test: what the store keeps of it, which the changes of the choice move. */
export interface MemoryChoiceBot extends Omit<ChoiceBot, 'standing' | 'guests' | 'topics'> {
  standing: BotStanding
  topics: ChoiceBot['topics']
  guests: ChoiceBot['guests']
  restedTopics: string[]
  restedItems: string[]
}

/** The store of the choice in memory (task 17.9): the rows, and the bots of each user, which the changes move as the Prisma store does. */
export class MemoryPlanChoices implements PlanChoiceStore {
  readonly rows = new Map<string, StoredPlanChoice>()
  readonly owned = new Map<string, MemoryChoiceBot[]>()
  readonly changes: PlanChoiceChange[] = []

  /** What the rule of the plan does when a plan shrinks: notes it, and a later shrink over an open one applies again. */
  shrink(userId: string, fromPlan: string, toPlan: string, at: Date): void {
    const before = this.rows.get(userId)
    this.rows.set(userId, {
      userId,
      fromPlan,
      toPlan,
      shrunkAt: at,
      appliedAt: null,
      chosenAt: before?.chosenAt ?? null,
      chosen: before?.chosen ?? null,
      chosenLimits: before?.chosenLimits ?? null
    })
  }

  find(userId: string): Promise<StoredPlanChoice | null> {
    return Promise.resolve(this.rows.get(userId) ?? null)
  }

  unapplied(most: number): Promise<readonly StoredPlanChoice[]> {
    return Promise.resolve([...this.rows.values()].filter(({ appliedAt }) => appliedAt === null).slice(0, most))
  }

  applied(after: string | null, most: number): Promise<readonly StoredPlanChoice[]> {
    return Promise.resolve(
      [...this.rows.values()]
        .filter(({ appliedAt, userId }) => appliedAt !== null && (after === null || userId > after))
        .toSorted((a, b) => a.userId.localeCompare(b.userId))
        .slice(0, most)
    )
  }

  bots(userId: string): Promise<readonly ChoiceBot[]> {
    return Promise.resolve((this.owned.get(userId) ?? []).map((bot) => ({ ...bot })))
  }

  change(userId: string, change: PlanChoiceChange): Promise<void> {
    this.changes.push(change)
    const bots = this.owned.get(userId) ?? []
    for (const bot of bots) {
      if (change.pause.includes(bot.id) && bot.standing === 'active') bot.standing = 'resting'
      if (change.resume.includes(bot.id) && bot.standing === 'resting') bot.standing = 'active'
    }
    for (const { botId, topics, items } of change.rests) {
      const bot = bots.find(({ id }) => id === botId)
      if (bot === undefined) continue
      bot.restedTopics = [...topics]
      bot.restedItems = [...items]
    }
    for (const { botId, keep } of change.guests) {
      const bot = bots.find(({ id }) => id === botId)
      if (bot === undefined) continue
      bot.guests = bot.guests.map((guest) => ({ ...guest, keepFirst: keep.includes(guest.userId) }))
    }
    return Promise.resolve()
  }

  markApplied(userId: string, shrunkAt: Date, at: Date): Promise<void> {
    const row = this.rows.get(userId)
    if (row !== undefined && row.shrunkAt.getTime() === shrunkAt.getTime())
      this.rows.set(userId, { ...row, appliedAt: at })
    return Promise.resolve()
  }

  saveChoice(userId: string, chosen: SavePlanChoice, limits: ChoiceLimits, at: Date): Promise<void> {
    const row = this.rows.get(userId)
    if (row !== undefined) this.rows.set(userId, { ...row, chosen, chosenLimits: limits, chosenAt: at })
    return Promise.resolve()
  }

  close(userId: string, shrunkAt: Date): Promise<void> {
    if (this.rows.get(userId)?.shrunkAt.getTime() === shrunkAt.getTime()) this.rows.delete(userId)
    return Promise.resolve()
  }
}
