import {
  botConfigurationSchema,
  type BotConfiguration,
  NETWORK,
  BOT_LANGUAGE,
  MAX_ITEM_LIMIT
} from '@quaerentor/contracts'
import { z } from 'zod'
import type { LegacyData } from '../domain/legacy-data.js'
import { switchedOffOutlets } from './plan-library.js'

/** The bot keeps the time zone of 0.1.0, which wrote every date of a post in Kyiv time, so its posts do not change. */
export const LEGACY_TIME_ZONE = 'Europe/Kyiv'

/**
 * How 0.1.0 judged, which its instructions to the model said for every bot: the importance by what it means for people in Ukraine, and what
 * an excluding group leaves in. The instructions are general now (I-86), so the owner's bot says it in its description.
 */
export const LEGACY_JUDGEMENT = [
  'Важливість оцінюй для людей в Україні:',
  '5 — змінює повсякденне життя чи гроші більшості людей в Україні вже зараз (чинний закон, новий курс чи тариф, графік відключень);',
  '4 — загальнонаціональне рішення або великий пакет допомоги; 3 — загальнонаціональна подія без негайного впливу;',
  '2 — стосується одного міста чи однієї галузі; 1 — дрібниця.',
  'Виключна група про обстріли стосується повідомлень, головна тема яких — обстріл: вона не виключає новину про пакет допомоги, де',
  'минулу атаку лише згадано, і новину про засоби ППО від партнерів.'
].join(' ')

/** The defaults of 0.1.0's environment variables that the configuration takes. */
const DEFAULT_SCHEDULE = ['07:00', '16:00']
const DEFAULT_LOOK_BACK_HOURS = 24
const DEFAULT_ITEM_LIMIT = 30
const DEFAULT_RETENTION_DAYS = 3

/** The data of 0.1.0 cannot be a bot of the service: what is wrong, and where. */
export class LegacyConfigurationInvalid extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`The configuration of 0.1.0 is not a bot's configuration: ${problems.join('; ')}`)
    this.name = 'LegacyConfigurationInvalid'
  }
}

const filesSchema = z.object({
  topics: z.object({ topics: z.array(z.unknown()) }),
  searchCriteria: z.object({ scope: z.string(), include: z.array(z.unknown()), exclude: z.array(z.unknown()) }),
  postTemplate: z.unknown(),
  languageRules: z.object({ notes: z.array(z.string()).default([]) }),
  sources: z
    .object({ sources: z.array(z.record(z.string(), z.unknown())), blocked: z.array(z.string()).default([]) })
    .loose()
})

const whole = (value: string | undefined, fallback: number): number => (value === undefined ? fallback : Number(value))
const list = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)

/** The channels the posts of 0.1.0 went to, in the order of `TELEGRAM_CHANNELS`. */
export const channelsOf = (data: LegacyData): string[] => list(data.environment['TELEGRAM_CHANNELS'])

/** The id of the destination of the channel at this place of `TELEGRAM_CHANNELS`: the first is `main`. */
export const destinationIdOf = (position: number): string =>
  position === 0 ? 'main' : `channel-${String(position + 1)}`

/** The times of the schedule in force in 0.1.0: those the owner set from the admin bot, else `SEARCH_SCHEDULE`, else its default. */
const scheduleTimesOf = (data: LegacyData): string[] => {
  const fromEnvironment = list(data.environment['SEARCH_SCHEDULE'])
  return [...(data.settings.scheduleTimes ?? (fromEnvironment.length > 0 ? fromEnvironment : DEFAULT_SCHEDULE))]
}

/** The items a post of 0.1.0 took at most: `NEWS_LIMIT`, which had no upper bound there. */
const itemLimitOf = (data: LegacyData): number => whole(data.environment['NEWS_LIMIT'], DEFAULT_ITEM_LIMIT)

/** What the move says when the bot gets a smaller item limit than 0.1.0 had: the service caps it. */
export function itemLimitNotes(data: LegacyData): string[] {
  const legacy = itemLimitOf(data)
  return legacy > MAX_ITEM_LIMIT
    ? [
        `the item limit of 0.1.0 is ${String(legacy)} (NEWS_LIMIT) and the bot gets ${String(MAX_ITEM_LIMIT)}, the most the service allows`
      ]
    : []
}

/**
 * The configuration of the owner's bot: the five files of 0.1.0 with the values of its environment and the switches and times the owner
 * set from its admin bot, which took the place of the files' and the environment's values there too.
 */
export function legacyConfiguration(data: LegacyData): BotConfiguration {
  const files = filesSchema.safeParse(data.files)
  if (!files.success) {
    throw new LegacyConfigurationInvalid(
      files.error.issues.map((issue) => `${issue.path.map(String).join('.')}: ${issue.message}`)
    )
  }
  const { topics, searchCriteria, postTemplate, languageRules, sources } = files.data
  const channels = channelsOf(data)
  if (channels.length === 0) {
    throw new LegacyConfigurationInvalid(['TELEGRAM_CHANNELS of the environment names no channel'])
  }
  const candidate = {
    description: `${searchCriteria.scope}\n\n${LEGACY_JUDGEMENT}`,
    language: BOT_LANGUAGE.Ukrainian,
    timeZone: LEGACY_TIME_ZONE,
    topics: topics.topics,
    include: searchCriteria.include,
    exclude: searchCriteria.exclude,
    languageNotes: languageRules.notes,
    sources: {
      ...sources,
      // An outlet that the owner switched off is one the bot blocks: no source uses it, and no run adds it again
      blocked: [...new Set([...sources.blocked, ...switchedOffOutlets(data)])],
      sources: sources.sources.map((source) => {
        const switched = data.settings.sourceSwitches[String(source['id'])]
        return switched === undefined ? source : { ...source, enabled: switched }
      })
    },
    schedule: { times: scheduleTimesOf(data) },
    lookBackHours: whole(data.environment['LOOK_BACK_HOURS'], DEFAULT_LOOK_BACK_HOURS),
    itemLimit: Math.min(itemLimitOf(data), MAX_ITEM_LIMIT),
    retention: {
      enabled: data.environment['RETENTION_ENABLED'] === 'true',
      days: whole(data.environment['RETENTION_DAYS'], DEFAULT_RETENTION_DAYS)
    },
    destinations: channels.map((channel, position) => ({
      id: destinationIdOf(position),
      network: NETWORK.Telegram,
      channel,
      template: postTemplate
    }))
  }
  const configuration = botConfigurationSchema.safeParse(candidate)
  if (!configuration.success) {
    throw new LegacyConfigurationInvalid(
      configuration.error.issues.map((issue) => `${issue.path.map(String).join('.')}: ${issue.message}`)
    )
  }
  return configuration.data
}
