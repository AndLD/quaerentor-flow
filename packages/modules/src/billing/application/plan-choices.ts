import { PLAN_CHOICE_BOT_STATE, type PlanChoice, type PlanChoiceBot, type SavePlanChoice } from '@quaerentor/contracts'
import {
  type Clock,
  describeError,
  failed,
  NOTIFICATION_KIND,
  type Notifier,
  type Result,
  succeeded,
  UNLIMITED
} from '@quaerentor/kernel'
import type { Limits } from '../../plans/index.js'
import {
  type ChoiceBot,
  type ChoiceLimits,
  candidatesOf,
  type Decision,
  decide,
  itemRef,
  type Preference,
  refusalOf,
  restsOf
} from './plan-choice-rules.js'

/** The token of `PlanChoices` among the providers. */
export const PLAN_CHOICES = Symbol('PlanChoices')

/** How many accounts one pass of the job takes, so that a long wait never makes one pass last for minutes. */
const PASS_SIZE = 200

/** A choice as the service keeps it: one row for an account whose plan shrank, while something is paused by the plan or waits for the choice. */
export interface StoredPlanChoice {
  readonly userId: string
  readonly fromPlan: string
  readonly toPlan: string
  readonly shrunkAt: Date
  /** When the service applied its default for that shrink; nothing while the job has not come to it. */
  readonly appliedAt: Date | null
  readonly chosenAt: Date | null
  readonly chosen: SavePlanChoice | null
  /** The limits that held when the user chose, so that a plan that grows later gives back the places it adds. */
  readonly chosenLimits: ChoiceLimits | null
}

/** What one pass puts right in the store: each list is what to change, and the store changes only what is still as it was read. */
export interface PlanChoiceChange {
  /** Active bots to pause with the reason `plan`: the schedule stops, a run that is at work goes on. */
  readonly pause: readonly string[]
  /** Bots the plan paused, to bring back. */
  readonly resume: readonly string[]
  /** For each bot kept, the topics and fixed items that rest now; what is not named comes back. */
  readonly rests: readonly {
    readonly botId: string
    readonly topics: readonly string[]
    readonly items: readonly string[]
  }[]
  /** For a bot the user named guests for: those who keep the access before the others. */
  readonly guests: readonly { readonly botId: string; readonly keep: readonly string[] }[]
  readonly at: Date
}

export interface PlanChoiceStore {
  find(userId: string): Promise<StoredPlanChoice | null>
  /** The accounts whose shrink the service has not applied yet, the oldest first. */
  unapplied(most: number): Promise<readonly StoredPlanChoice[]>
  /** The accounts with a choice that the service applied and that is still open, the oldest first, after `after`. */
  applied(after: string | null, most: number): Promise<readonly StoredPlanChoice[]>
  /** The user's bots (not deleted) with their newest topics, guests and what is left out now. */
  bots(userId: string): Promise<readonly ChoiceBot[]>
  change(userId: string, change: PlanChoiceChange): Promise<void>
  /** Marks the shrink noted at `shrunkAt` as applied; nothing when a later shrink was noted since. */
  markApplied(userId: string, shrunkAt: Date, at: Date): Promise<void>
  saveChoice(userId: string, chosen: SavePlanChoice, limits: ChoiceLimits, at: Date): Promise<void>
  /** Takes the row noted at `shrunkAt` away, and the owner's choice of guests with it: nothing is paused by the plan any more. Nothing when a later shrink was noted since. */
  close(userId: string, shrunkAt: Date): Promise<void>
}

/** What this needs of the rest of the service: the user's limits, the schedule of a bot after its state changed, and the room of the guests. */
export interface PlanChoiceEnvironment {
  readonly limits: { limitsOf(userId: string): Promise<Limits> }
  readonly schedules: { syncSchedule(userId: string, botId: string): Promise<void> }
  readonly guests: { applyTo(ownerId: string): Promise<number> }
}

/** What a shrink left out: the bots paused, the topics and the fixed items rested. */
interface LeftOut {
  readonly bots: number
  readonly topics: number
  readonly fixedItems: number
}

/** How far one pass may go: the first two also pause and rest what the plan does not allow, the last only gives back. */
type Pass = 'shrink' | 'choose' | 'restore'

/** What the user chose, with the limits that held then; nothing before they chose. */
const preferenceOf = ({ chosen, chosenLimits }: StoredPlanChoice): Preference =>
  chosen === null || chosenLimits === null ? null : { save: chosen, limits: chosenLimits }

const limitsOf = ({ bots, topicsPerBot, fixedItemsPerBot, guestsPerBot }: Limits): ChoiceLimits => ({
  bots,
  topicsPerBot,
  fixedItemsPerBot,
  guestsPerBot
})

/**
 * What a user keeps active when their plan shrinks (task 17.9). **Every way a plan shrinks leads here by one place**, the rule of the plan (`followPlan`): it writes
 * a row of the choice in the transaction that lowers the plan, and this turns it into what is paused. An account whose plan did not shrink has no row, so nothing
 * of it is paused, also the accounts that are over the limits of the Free plan today.
 *
 * Until the user chooses, the oldest bot and its first topics and fixed items stay active, and the guests who came first keep the access; the rest is paused
 * (a bot with the reason `plan`, a topic or a fixed item as a rest), never deleted, and the user is told once. When the plan allows more, what it rested comes
 * back. What the user paused themself stays paused. A run that is at work is not broken off: only the schedule stops.
 */
export class PlanChoices {
  constructor(
    private readonly store: PlanChoiceStore,
    private readonly around: PlanChoiceEnvironment,
    private readonly notifier: Notifier,
    private readonly clock: Clock,
    private readonly failed: (error: unknown, userId: string) => void = () => undefined
  ) {}

  /** One account's pass; a failure is reported and leaves the others to their own, and the next pass tries it again. */
  private async applyQuietly(stored: StoredPlanChoice, pass: Pass): Promise<void> {
    try {
      await this.apply(stored, pass)
    } catch (error) {
      this.failed(error, stored.userId)
    }
  }

  /** The job of the billing: the shrinks not applied yet are, and what the plan rested comes back where the plan allows it. */
  async settle(): Promise<void> {
    for (const stored of await this.store.unapplied(PASS_SIZE)) await this.applyQuietly(stored, 'shrink')
    let after: string | null = null
    for (;;) {
      const page = await this.store.applied(after, PASS_SIZE)
      for (const stored of page) await this.applyQuietly(stored, 'restore')
      const last = page.at(-1)
      if (last === undefined || page.length < PASS_SIZE) break
      after = last.userId
    }
  }

  /** Applies the shrink of one account now, as the job would: the end of a trial calls it, so that the user need not wait for the job. */
  async settleFor(userId: string): Promise<void> {
    const stored = await this.store.find(userId)
    if (stored !== null && stored.appliedAt === null) await this.applyQuietly(stored, 'shrink')
  }

  /** The choice of the user as the page shows it. An account whose plan did not shrink, or that has nothing paused by the plan, gets `open: false`. */
  async mine(userId: string): Promise<PlanChoice> {
    let stored = await this.store.find(userId)
    if (stored !== null) {
      await this.apply(stored, stored.appliedAt === null ? 'shrink' : 'restore')
      stored = await this.store.find(userId)
    }
    return this.describe(userId, stored)
  }

  /** Keeps what the user chose active and pauses the rest of what the plan does not hold; refused, and nothing changed, for more than the plan allows. */
  async save(userId: string, save: SavePlanChoice): Promise<Result<PlanChoice, string>> {
    if ((await this.store.find(userId)) === null)
      return failed('the plan of the account did not shrink, so there is nothing to choose')
    const limits = limitsOf(await this.around.limits.limitsOf(userId))
    const reason = refusalOf(await this.store.bots(userId), limits, save)
    if (reason !== null) return failed(reason)
    await this.store.saveChoice(userId, save, limits, this.clock.now())
    const choice = await this.store.find(userId)
    if (choice !== null) await this.apply(choice, 'choose')
    return succeeded(await this.describe(userId, await this.store.find(userId)))
  }

  private async apply(stored: StoredPlanChoice, pass: Pass): Promise<void> {
    const { userId } = stored
    const bots = await this.store.bots(userId)
    const limits = limitsOf(await this.around.limits.limitsOf(userId))
    const decision = decide(bots, limits, preferenceOf(stored))
    const change = this.changeOf(bots, decision, limits, pass)
    await this.store.change(userId, change)
    // Every bot of the plan's places has its schedule mirrored again, so that a queue that failed after the state changed is put right by the next pass
    for (const { id } of candidatesOf(bots)) await this.around.schedules.syncSchedule(userId, id)
    if (pass !== 'restore') await this.around.guests.applyTo(userId)
    if (pass === 'shrink') {
      await this.store.markApplied(userId, stored.shrunkAt, this.clock.now())
      const news = this.newlyLeftOut(bots, change)
      if (news.bots + news.topics + news.fixedItems > 0) await this.tell(stored, news)
    }
    if (await this.nothingLeft(userId)) await this.store.close(userId, stored.shrunkAt)
  }

  private changeOf(bots: readonly ChoiceBot[], decision: Decision, limits: ChoiceLimits, pass: Pass): PlanChoiceChange {
    const candidates = candidatesOf(bots)
    const downwards = pass !== 'restore'
    const pause = downwards
      ? candidates.filter(({ id, standing }) => standing === 'active' && !decision.bots.has(id)).map(({ id }) => id)
      : []
    const resting = candidates.filter(({ id, standing }) => standing === 'resting' && decision.bots.has(id))
    // Coming back takes only the room that is free: every bot that is not at rest by the plan holds its place, the user's own pause too, so that pausing
    // one never sets another going
    const holding = bots.filter(({ standing }) => standing !== 'resting').length
    const room = limits.bots === UNLIMITED ? resting.length : Math.max(0, limits.bots - holding)
    const resume = (downwards ? resting : resting.slice(0, room)).map(({ id }) => id)
    const resumed = new Set(resume)
    const rests = bots
      .filter(
        ({ id, standing }) =>
          (standing === 'active' && decision.bots.has(id)) ||
          resumed.has(id) ||
          (standing !== 'active' && standing !== 'resting')
      )
      .map((bot) => {
        const wanted = restsOf(bot, decision)
        // Coming back only gives: what is rested now and is not wanted rested goes; nothing new is rested
        const now = { topics: new Set(bot.restedTopics), items: new Set(bot.restedItems) }
        return downwards
          ? { botId: bot.id, ...wanted }
          : {
              botId: bot.id,
              topics: wanted.topics.filter((id) => now.topics.has(id)),
              items: wanted.items.filter((ref) => now.items.has(ref))
            }
      })
    const guests = downwards ? [...decision.guests].map(([botId, keep]) => ({ botId, keep })) : []
    return { pause, resume, rests, guests, at: this.clock.now() }
  }

  /** Whether the plan paused or rested nothing now, so that the row of the choice has done its work. */
  private async nothingLeft(userId: string): Promise<boolean> {
    const bots = await this.store.bots(userId)
    return bots.every(
      ({ standing, restedTopics, restedItems }) =>
        standing !== 'resting' && restedTopics.length === 0 && restedItems.length === 0
    )
  }

  /** What this pass leaves out that was active before it: the bots it pauses, and the topics and fixed items it rests that were not rested already. */
  private newlyLeftOut(bots: readonly ChoiceBot[], change: PlanChoiceChange): LeftOut {
    let topics = 0
    let fixedItems = 0
    for (const rest of change.rests) {
      const before = bots.find(({ id }) => id === rest.botId)
      topics += rest.topics.filter((id) => !before?.restedTopics.includes(id)).length
      fixedItems += rest.items.filter((ref) => !before?.restedItems.includes(ref)).length
    }
    return { bots: change.pause.length, topics, fixedItems }
  }

  /** Tells the user once for each shrink what was paused and where to choose; a notice that fails is logged by the notifier and does not undo the pause. */
  private async tell(stored: StoredPlanChoice, left: LeftOut): Promise<void> {
    await this.notifier.tell(stored.userId, {
      kind: NOTIFICATION_KIND.PlanChoice,
      params: { toPlan: stored.toPlan, ...left },
      key: `plan-choice-${stored.userId}-${String(stored.shrunkAt.getTime())}`
    })
  }

  private async describe(userId: string, stored: StoredPlanChoice | null): Promise<PlanChoice> {
    const limits = limitsOf(await this.around.limits.limitsOf(userId))
    if (stored === null) return { open: false, chosen: false, shrunkAt: null, limits, bots: [] }
    const bots = await this.store.bots(userId)
    const decision = decide(bots, limits, preferenceOf(stored))
    return {
      open: true,
      chosen: stored.chosenAt !== null,
      shrunkAt: stored.shrunkAt.toISOString(),
      limits,
      bots: bots.map((bot) => this.describeBot(bot, decision))
    }
  }

  private describeBot(bot: ChoiceBot, decision: Decision): PlanChoiceBot {
    const keptTopics = decision.topics.get(bot.id)
    const keptItems = decision.items.get(bot.id)
    const guestOrder = decision.guests.get(bot.id)
    const state =
      bot.standing === 'active'
        ? PLAN_CHOICE_BOT_STATE.Active
        : bot.standing === 'resting'
          ? PLAN_CHOICE_BOT_STATE.Resting
          : PLAN_CHOICE_BOT_STATE.Paused
    return {
      id: bot.id,
      name: bot.name,
      state,
      topics: bot.topics.map((topic) => ({
        id: topic.id,
        name: topic.name,
        kept: keptTopics === undefined ? !bot.restedTopics.includes(topic.id) : keptTopics.has(topic.id),
        fixedItems: topic.items.map((item) => ({
          id: itemRef(topic.id, item.id),
          label: item.label,
          kept:
            keptItems === undefined
              ? !bot.restedItems.includes(itemRef(topic.id, item.id))
              : keptItems.has(itemRef(topic.id, item.id))
        }))
      })),
      guests: bot.guests.map(({ userId, label, resting }) => ({
        userId,
        label,
        kept: guestOrder === undefined ? !resting : guestOrder.includes(userId)
      }))
    }
  }
}

/** What the end of a trial does once the plan dropped: applies the shrink of that account now, so that the user need not wait for the job of the billing. */
export const afterTrialEnd =
  (choices: Pick<PlanChoices, 'settleFor'>) =>
  ({ userId }: { readonly userId: string }): Promise<void> =>
    choices.settleFor(userId)

/** What a failed pass of one account is reported with: the log line, and the account it was about. */
export const reportedTo =
  (log: { error(fields: Record<string, unknown>, message: string): void }) =>
  (error: unknown, userId: string): void => {
    log.error({ error: describeError(error), userId }, 'what stays active was not applied')
  }
