/** The topics and fixed items of a bot that its user's plan leaves out for now (task 17.9): a topic by its id, a fixed item as `topicId/itemId`. */
export interface PlanRests {
  readonly topics: readonly string[]
  readonly items: readonly string[]
}

/** What of a bot's configuration the rests read and cut: its topics with their fixed items, and the queries of each topic. */
interface Restable {
  readonly topics: readonly { readonly id: string; readonly fixedItems: readonly { readonly id: string }[] }[]
  readonly include: readonly { readonly topicId: string }[]
}

/** No rest: the bot runs with all it has. */
export const NO_RESTS: PlanRests = { topics: [], items: [] }

/**
 * The configuration a run takes once the plan's rests are left out: the topics at rest are not searched or written, nor are their queries, and the fixed
 * items at rest are not filled. The settings themselves keep everything, so that what comes back when the plan allows it is as it was. A bot never loses
 * its last topic this way: the rules of the choice keep at least one.
 */
export function withoutRests<Configuration extends Restable>(
  configuration: Configuration,
  rests: PlanRests
): Configuration {
  if (rests.topics.length === 0 && rests.items.length === 0) return configuration
  const topics = configuration.topics
    .filter(({ id }) => !rests.topics.includes(id))
    .map((topic) => ({
      ...topic,
      fixedItems: topic.fixedItems.filter((item) => !rests.items.includes(`${topic.id}/${item.id}`))
    }))
  if (topics.length === 0) return configuration
  const kept = new Set(topics.map(({ id }) => id))
  return { ...configuration, topics, include: configuration.include.filter(({ topicId }) => kept.has(topicId)) }
}
