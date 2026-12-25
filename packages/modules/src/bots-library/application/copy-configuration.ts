import {
  botSourcesSchema,
  type CreateBot,
  createBotSchema,
  DEFAULT_REVIEW_RULES,
  DESTINATION_MODE,
  DIGEST_CHANNEL,
  googleNewsSourceOf,
  NETWORK,
  type PublicBot,
  SOURCE_KIND,
  type Source,
  tagKeyOf,
  tagSchema
} from '@quaerentor/contracts'
import type { z } from 'zod'

/** The id of the digest of a copy: a copy has at most one. */
const DIGEST_ID = 'digest'

/** The tags of the public view that are tags still, each once. */
const tagsOf = (tags: readonly string[]): string[] =>
  tags.filter(
    (tag, index) =>
      tagSchema.safeParse(tag).success && tags.findIndex((other) => tagKeyOf(other) === tagKeyOf(tag)) === index
  )

/**
 * The sources of a copy: those that the page shows as the bot's own, and Google News in the bot's language when the page shows none of that kind,
 * so that a copy of a bot whose search was all private still has a way to search. The feeds are the page's, each once by its site.
 */
function sourcesOf(bot: PublicBot): z.input<typeof botSourcesSchema> {
  const { searchSources } = bot.settings
  const parsed = botSourcesSchema.safeParse(searchSources)
  const own = parsed.success ? parsed.data : null
  if (own === null) return { sources: [googleNewsSourceOf(bot.language)] }
  const hasSearch = own.sources.some((source) => source.kind !== SOURCE_KIND.Rss && source.enabled)
  const sources: Source[] = hasSearch ? own.sources : [googleNewsSourceOf(bot.language), ...own.sources]
  return { ...own, sources }
}

/**
 * The bot that a copy of a public bot is made of (task 25.6, widened by I-193): built from the public view and from nothing else, so that what the page
 * does not show cannot be copied. It holds every setting that the page shows, as it was typed: the topics with their parts and fixed items (the
 * data requests with their addresses, queries, headers and bodies, and the variables `{secret:NAME}` of the secrets, which hold no value in a copy), the
 * words, the exclusions, the notes to the model, the schedule, the look-back, the limits and the retention, and the bot's own sources.
 * It holds no channel and no key, and has the review before publishing off. The templates are kept until a channel is connected, the one of the digest is
 * the digest's. Nothing when what the public sees does not make a bot that is valid.
 */
export function copiedBotOf(bot: PublicBot): CreateBot | null {
  const made = createBotSchema.safeParse(copiedDraftOf(bot))
  return made.success ? made.data : null
}

/** What `copiedBotOf` checks: the bot before its settings are read by the contract, so that every value in it can be told from where it came. */
export function copiedDraftOf(bot: PublicBot): z.input<typeof createBotSchema> {
  const { settings } = bot
  const digest = settings.templates.find(({ network }) => network === NETWORK.Digest)
  const kept = settings.templates.filter(({ network }) => network !== NETWORK.Digest)
  return {
    name: bot.name,
    configuration: {
      description: settings.gathers,
      tags: tagsOf(bot.tags),
      language: bot.language,
      timeZone: settings.schedule.timeZone,
      topics: settings.topics,
      include: settings.include,
      exclude: settings.exclude,
      languageNotes: settings.languageNotes,
      sources: sourcesOf(bot),
      schedule: { times: settings.schedule.times },
      lookBackHours: settings.lookBackHours,
      itemLimit: settings.itemLimit,
      retention: settings.retention,
      reviewBeforePublishing: false,
      reviewRules: DEFAULT_REVIEW_RULES,
      destinations:
        digest === undefined
          ? []
          : [
              {
                id: DIGEST_ID,
                network: NETWORK.Digest,
                channel: DIGEST_CHANNEL,
                template: digest.template,
                mode: DESTINATION_MODE.Live
              }
            ],
      ...(kept.length > 0 && { keptTemplates: kept })
    }
  }
}
