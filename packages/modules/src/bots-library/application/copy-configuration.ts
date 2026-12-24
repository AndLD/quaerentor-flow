import {
  botSourcesSchema,
  type CreateBot,
  createBotSchema,
  DEFAULT_REVIEW_RULES,
  googleNewsSourceOf,
  LIBRARY_KIND,
  type PublicBot,
  SOURCE_KIND,
  type Source,
  tagKeyOf,
  tagSchema
} from '@quaerentor/contracts'
import type { z } from 'zod'

/** The days a retention that is off would keep a post: the Free plan's, as a new bot has it. */
const RETENTION_DAYS = 14
/** How many items a search of the feeds may bring, as a source of feeds that a user's choice makes has it. */
const FEED_CANDIDATES = 30
/** The most items a post lists, as a new bot has it. */
const ITEM_LIMIT = 30

/** A source of the library that the page showed, and that the library holds as it was shown. */
export interface CopiedEntry {
  readonly kind: string
  readonly address: string
}

/** The host of a feed's address without `www.`, by which a bot's feeds are told apart. */
const siteOf = (address: string): string | null => {
  const host = URL.parse(address)
    ?.hostname.toLowerCase()
    .replace(/^www\./, '')
  return host === undefined || host === '' ? null : host
}

/** The feeds of the entries that a bot's sources can name: an address over HTTPS, a site once. Any other is left out, never made into a feed that does not work. */
function feedsOf(entries: readonly CopiedEntry[]): { domain: string; url: string }[] {
  const feeds = new Map<string, { domain: string; url: string }>()
  for (const { kind, address } of entries) {
    const domain = kind === LIBRARY_KIND.Feed && address.startsWith('https://') ? siteOf(address) : null
    if (domain === null || feeds.has(domain)) continue
    const feed = { domain, url: address }
    const named = botSourcesSchema.safeParse({
      sources: [{ id: 'rss', kind: SOURCE_KIND.Rss, enabled: true, maxCandidates: FEED_CANDIDATES, feeds: [feed] }]
    })
    if (named.success) feeds.set(domain, feed)
  }
  return [...feeds.values()]
}

/** The tags of the public view that are tags still, each once: one that the cleaning altered into something else is left out. */
const tagsOf = (tags: readonly string[]): string[] =>
  tags.filter(
    (tag, index) =>
      tagSchema.safeParse(tag).success && tags.findIndex((other) => tagKeyOf(other) === tagKeyOf(tag)) === index
  )

/**
 * The bot that a copy of a public bot is made of (task 25.6): built from the public view and from nothing else, so that what the page does not show
 * cannot be copied. It has the bot's name, tags, language, what it gathers, its topics with their parts, words and queries, and its schedule with
 * its time zone; the search of Google News in its language, and the feeds that the library shows for it; no channel, no key, no template (a channel
 * takes the template of a new one), no fixed item, no limit of items, no exclusion and no note to the model, which the page does not show; and the
 * settings of a new bot where the page shows none. What a text had cut to a host stays so: no address is made of it. Nothing when what the public sees
 * does not make a bot that is valid (a name or a word that the cleaning emptied).
 */
export function copiedBotOf(bot: PublicBot, entries: readonly CopiedEntry[]): CreateBot | null {
  const made = createBotSchema.safeParse(copiedDraftOf(bot, entries))
  return made.success ? made.data : null
}

/** What `copiedBotOf` checks: the bot before its settings are read by the contract, so that every value in it can be told from where it came. */
export function copiedDraftOf(bot: PublicBot, entries: readonly CopiedEntry[]): z.input<typeof createBotSchema> {
  const { settings } = bot
  const feeds = feedsOf(entries)
  return {
    name: bot.name,
    configuration: {
      description: settings.gathers,
      tags: tagsOf(bot.tags),
      language: bot.language,
      timeZone: settings.schedule.timeZone,
      topics: settings.topics.map(({ id, name, icon, note, parts }) => ({
        id,
        name,
        ...(icon !== undefined && { icon }),
        ...(note !== undefined && { note }),
        parts
      })),
      include: settings.include,
      sources: {
        sources: [
          googleNewsSourceOf(bot.language),
          ...(feeds.length === 0
            ? []
            : [
                {
                  id: 'rss',
                  kind: SOURCE_KIND.Rss,
                  enabled: true,
                  maxCandidates: FEED_CANDIDATES,
                  feeds
                } satisfies Source
              ])
        ]
      },
      schedule: { times: settings.schedule.times },
      itemLimit: ITEM_LIMIT,
      retention: { enabled: false, days: RETENTION_DAYS },
      reviewBeforePublishing: false,
      reviewRules: DEFAULT_REVIEW_RULES,
      destinations: []
    }
  }
}
