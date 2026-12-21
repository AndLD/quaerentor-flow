import {
  type BotLanguage,
  type BotProposal,
  botProposalSchema,
  IDEA_DESCRIPTION_MAX,
  IDEA_NAME_MAX,
  MAX_LOOK_BACK_HOURS,
  MAX_QUERIES_OF_A_TOPIC,
  MAX_SEARCH_QUERY_LENGTH
} from '@quaerentor/contracts'

/** The period of a proposal that names none, and the shortest one proposed. */
const DEFAULT_LOOK_BACK_HOURS = 24

/** What a model wrote of a bot, before the limits are applied. */
export interface DraftedBot {
  readonly name: string
  readonly description: string
  readonly lookBackHours: number
  readonly topics: readonly {
    readonly name: string
    readonly icon: string
    readonly queries: readonly string[]
    readonly words: readonly string[]
  }[]
  readonly exclude: readonly { readonly group: string; readonly words: readonly string[] }[]
  readonly narrowed: boolean
  readonly web: boolean
  readonly caveat: string
}

const cut = (text: string, max: number): string => text.trim().slice(0, max).trim()

/** The texts that say something, each once, cut to their longest. */
const textsOf = (texts: readonly string[], max: number): string[] => [
  ...new Set(texts.map((text) => cut(text, max)).filter((text) => text !== ''))
]

/**
 * The proposal that a drafted bot makes within the limits: texts cut, empty ones dropped, no more topics than the plan allows and no more
 * queries than a topic holds. Null where nothing usable is left.
 */
export function proposalOf(drafted: DraftedBot, language: BotLanguage, maxTopics: number): BotProposal | null {
  const topics = drafted.topics.flatMap(({ name, icon, queries, words }) => {
    const title = cut(name, IDEA_NAME_MAX)
    const searched = textsOf(queries, MAX_SEARCH_QUERY_LENGTH).slice(0, MAX_QUERIES_OF_A_TOPIC)
    if (title === '' || searched.length === 0) return []
    const named = textsOf(words, IDEA_NAME_MAX)
    const mark = cut(icon, 8)
    return [
      {
        name: title,
        ...(mark !== '' && { icon: mark }),
        queries: searched,
        words: named.length === 0 ? [title] : named
      }
    ]
  })
  const hours = Math.round(drafted.lookBackHours)
  const proposal = botProposalSchema.safeParse({
    name: cut(drafted.name, IDEA_NAME_MAX),
    description: cut(drafted.description, IDEA_DESCRIPTION_MAX),
    language,
    lookBackHours: Math.min(Math.max(hours || DEFAULT_LOOK_BACK_HOURS, DEFAULT_LOOK_BACK_HOURS), MAX_LOOK_BACK_HOURS),
    topics: topics.slice(0, maxTopics),
    exclude: drafted.exclude.flatMap(({ group, words }) => {
      const name = cut(group, IDEA_NAME_MAX)
      const named = textsOf(words, IDEA_NAME_MAX)
      return name === '' || named.length === 0 ? [] : [{ group: name, words: named }]
    }),
    narrowed: drafted.narrowed || topics.length > maxTopics,
    web: drafted.web,
    caveat: cut(drafted.caveat, IDEA_DESCRIPTION_MAX)
  })
  return proposal.success ? proposal.data : null
}
