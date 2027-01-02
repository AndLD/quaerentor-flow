import type { SavePlanChoice } from '@quaerentor/contracts'
import { UNLIMITED, type Limit } from '@quaerentor/kernel'

// What stays active when a plan shrinks (task 17.9, billing "A smaller plan"), as pure rules: the default the service applies until the user chooses (the
// oldest bot, its first topics and items, the guests who came first), the same rule with the user's preference in front, and the check of a choice.

/** A fixed item of a topic: its own id and a line to tell it by. Its place in a choice is `topicId/itemId`. */
export interface ChoiceItem {
  readonly id: string
  readonly label: string
}

export interface ChoiceTopic {
  readonly id: string
  readonly name: string
  readonly items: readonly ChoiceItem[]
}

/** A guest of a bot, the oldest first in the list that holds them; the owner's earlier choice is `keepFirst`. */
export interface ChoiceGuest {
  readonly userId: string
  readonly label: string
  readonly keepFirst: boolean
  /** Whether the bot's room has put the guest to rest: the access does not hold now. */
  readonly resting: boolean
}

/**
 * How a bot stands: `active`; `resting`, paused by the plan (it comes back when the plan allows it); `paused`, paused by its user, which stays so and takes
 * no place of the plan's; `other`, paused for a reason of the service's own (failing runs, a block, a missing chat, a handover), which this never touches.
 */
export type BotStanding = 'active' | 'resting' | 'paused' | 'other'

export interface ChoiceBot {
  readonly id: string
  readonly name: string
  readonly createdAt: Date
  readonly standing: BotStanding
  readonly topics: readonly ChoiceTopic[]
  readonly guests: readonly ChoiceGuest[]
  /** The topics and the fixed items (as `topicId/itemId`) the plan leaves out now. */
  readonly restedTopics: readonly string[]
  readonly restedItems: readonly string[]
}

/** The limits a choice is made within: the bots, the topics and fixed items of a bot, the guests of a bot. */
export interface ChoiceLimits {
  readonly bots: Limit
  readonly topicsPerBot: Limit
  readonly fixedItemsPerBot: Limit
  readonly guestsPerBot: number
}

/** What the user chose, with the limits that held when they chose it (so that a plan that grows later gives back more than they named), or nothing before they did. */
export type Preference = { readonly save: SavePlanChoice; readonly limits: ChoiceLimits } | null

/** What stays active: the bots, for each the topics and the fixed items, and for a bot the user named guests for, those guests in the order that holds. */
export interface Decision {
  readonly bots: ReadonlySet<string>
  readonly topics: ReadonlyMap<string, ReadonlySet<string>>
  readonly items: ReadonlyMap<string, ReadonlySet<string>>
  readonly guests: ReadonlyMap<string, readonly string[]>
}

/** A topic is never left out altogether: a bot with none has nothing to run, so a limit of none keeps the first one. */
const leastTopics = (limit: Limit): Limit => (limit === UNLIMITED ? limit : Math.max(1, limit))

const take = <Item>(ordered: readonly Item[], limit: Limit): readonly Item[] =>
  limit === UNLIMITED ? ordered : ordered.slice(0, limit)

/**
 * How many the plan keeps of something the user named `named` of, when it allowed `then` at the time: exactly what they named, and what the plan allows
 * beyond what it allowed then (a user who kept one of two places keeps one, and a plan that grows gives back the places it adds). Where they named nothing, the limit.
 */
function allowance(limit: Limit, named: number | undefined, then: Limit | undefined): Limit {
  if (named === undefined || then === undefined) return limit
  if (limit === UNLIMITED) return UNLIMITED
  if (then === UNLIMITED) return Math.min(limit, named)
  return Math.min(limit, named + Math.max(0, limit - then))
}

/** The ones the user named that are among `ordered`, in the user's order, then the rest in their own. */
function preferring<Item>(
  ordered: readonly Item[],
  key: (item: Item) => string,
  named: readonly string[] | undefined
): readonly Item[] {
  if (named === undefined || named.length === 0) return ordered
  const byKey = new Map(ordered.map((item) => [key(item), item]))
  const first = named.flatMap((name) => byKey.get(name) ?? [])
  const chosen = new Set(first.map(key))
  return [...first, ...ordered.filter((item) => !chosen.has(key(item)))]
}

/** The bots a plan's slots are for: the active ones and the ones the plan paused, oldest first. What the user paused, and what the service paused for its own reasons, take none. */
export const candidatesOf = (bots: readonly ChoiceBot[]): readonly ChoiceBot[] =>
  bots
    .filter(({ standing }) => standing === 'active' || standing === 'resting')
    .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))

export const itemRef = (topicId: string, itemId: string): string => `${topicId}/${itemId}`

/**
 * What stays active within the limits: the user's preference where they made one, else the default (the oldest bot, the first topics, the first fixed items of
 * the topics kept, and nothing said of the guests, whom the room of a bot keeps oldest first). A user's bots that are not candidates are not in it.
 */
export function decide(bots: readonly ChoiceBot[], limits: ChoiceLimits, preference: Preference): Decision {
  const candidates = candidatesOf(bots)
  const kept = take(
    preferring(candidates, ({ id }) => id, preference?.save.bots),
    allowance(limits.bots, preference?.save.bots.length, preference?.limits.bots)
  )
  const topics = new Map<string, ReadonlySet<string>>()
  const items = new Map<string, ReadonlySet<string>>()
  const guests = new Map<string, readonly string[]>()
  const others = bots.filter(({ standing }) => standing !== 'active' && standing !== 'resting')
  for (const bot of [...kept, ...others]) {
    const namedTopics = preference?.save.topics[bot.id]
    const keptTopics = take(
      preferring(bot.topics, ({ id }) => id, namedTopics),
      leastTopics(allowance(limits.topicsPerBot, namedTopics?.length, preference?.limits.topicsPerBot))
    )
    const keptIds = new Set(keptTopics.map(({ id }) => id))
    topics.set(bot.id, keptIds)
    const natural = bot.topics
      .filter(({ id }) => keptIds.has(id))
      .flatMap((topic) => topic.items.map((item) => itemRef(topic.id, item.id)))
    const namedItems = preference?.save.fixedItems[bot.id]
    const keptItems = take(
      preferring(natural, (ref) => ref, namedItems),
      allowance(limits.fixedItemsPerBot, namedItems?.length, preference?.limits.fixedItemsPerBot)
    )
    items.set(bot.id, new Set(keptItems))
    const named = preference?.save.guests[bot.id]
    if (named !== undefined) {
      guests.set(
        bot.id,
        named.slice(0, Number(allowance(limits.guestsPerBot, named.length, preference?.limits.guestsPerBot)))
      )
    }
  }
  return { bots: new Set(kept.map(({ id }) => id)), topics, items, guests }
}

/** The topics and the fixed items of a kept bot that the decision leaves out: what the plan rests. */
export function restsOf(
  bot: ChoiceBot,
  decision: Decision
): { readonly topics: readonly string[]; readonly items: readonly string[] } {
  const keptTopics = decision.topics.get(bot.id) ?? new Set<string>()
  const keptItems = decision.items.get(bot.id) ?? new Set<string>()
  return {
    topics: bot.topics.filter(({ id }) => !keptTopics.has(id)).map(({ id }) => id),
    items: bot.topics
      .flatMap((topic) => topic.items.map((item) => itemRef(topic.id, item.id)))
      .filter((ref) => !keptItems.has(ref))
  }
}

/** Why a choice is refused, or nothing when it holds: it names what the account does not have, or more than the plan allows. */
export function refusalOf(bots: readonly ChoiceBot[], limits: ChoiceLimits, save: SavePlanChoice): string | null {
  const candidates = new Map(candidatesOf(bots).map((bot) => [bot.id, bot]))
  const overLimit = (count: number, limit: Limit): boolean => limit !== UNLIMITED && count > limit
  if (new Set(save.bots).size !== save.bots.length) return 'a bot is named twice'
  if (save.bots.some((id) => !candidates.has(id))) return 'a bot is named that the plan can keep active'
  if (overLimit(save.bots.length, limits.bots)) return 'more bots than the plan allows'
  const namedOfOthers = [save.topics, save.fixedItems, save.guests]
    .flatMap((map) => Object.keys(map))
    .some((id) => !save.bots.includes(id))
  if (namedOfOthers) return 'topics, items or guests are named for a bot that is not kept'
  for (const id of save.bots) {
    const bot = candidates.get(id)
    if (bot === undefined) continue
    const topicIds = save.topics[id]
    const reason = refusalOfBot(bot, limits, topicIds, save.fixedItems[id], save.guests[id])
    if (reason !== null) return reason
  }
  return null
}

function refusalOfBot(
  bot: ChoiceBot,
  limits: ChoiceLimits,
  topicIds: readonly string[] | undefined,
  refs: readonly string[] | undefined,
  guestIds: readonly string[] | undefined
): string | null {
  const over = (count: number, limit: Limit): boolean => limit !== UNLIMITED && count > limit
  const own = new Set(bot.topics.map(({ id }) => id))
  if (topicIds !== undefined) {
    if (topicIds.length === 0) return 'a bot keeps at least one topic'
    if (new Set(topicIds).size !== topicIds.length || topicIds.some((id) => !own.has(id)))
      return 'a topic is named that the bot does not have'
    if (over(topicIds.length, leastTopics(limits.topicsPerBot))) return 'more topics than the plan allows'
  }
  if (refs !== undefined) {
    const keptTopics = new Set(
      topicIds ?? bot.topics.slice(0, leastTopicsCount(limits.topicsPerBot)).map(({ id }) => id)
    )
    const known = new Set(
      bot.topics
        .filter(({ id }) => keptTopics.has(id))
        .flatMap((topic) => topic.items.map((item) => itemRef(topic.id, item.id)))
    )
    if (new Set(refs).size !== refs.length || refs.some((ref) => !known.has(ref)))
      return 'a fixed item is named that the topics kept do not have'
    if (over(refs.length, limits.fixedItemsPerBot)) return 'more fixed items than the plan allows'
  }
  if (guestIds !== undefined) {
    const guests = new Set(bot.guests.map(({ userId }) => userId))
    if (new Set(guestIds).size !== guestIds.length || guestIds.some((id) => !guests.has(id)))
      return 'a guest is named that the bot does not have'
    if (guestIds.length > limits.guestsPerBot) return 'more guests than the plan allows'
  }
  return null
}

const leastTopicsCount = (limit: Limit): number => (limit === UNLIMITED ? Number.MAX_SAFE_INTEGER : Math.max(1, limit))
