import {
  type CreateBot,
  createBotSchema,
  DEFAULT_REVIEW_RULES,
  DESTINATION_MODE,
  DIGEST_CHANNEL,
  NETWORK,
  type PublicBot,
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
      // A copy takes new sites by itself whatever its author chose (28.8): the checkbox is the copy's owner's to switch off
      sources: { ...settings.searchSources, outlets: { ...settings.searchSources.outlets, addByItself: true } },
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
