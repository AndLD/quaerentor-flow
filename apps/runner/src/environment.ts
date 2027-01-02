import {
  DEFAULT_RUNNER_GROUP,
  logLevelSchema,
  portSchema,
  runnerGroupSchema,
  STAGE,
  type StageConcurrency
} from '@quaerentor/kernel'
import { errorReportingEnvironment } from '@quaerentor/modules/errors'
import { supportAddressOf } from '@quaerentor/modules/accounts'
import type { ServiceBotSettings } from '@quaerentor/modules/nest'
import { type RunSettings, runSettingsEnvironment, runSettingsOf } from '@quaerentor/modules/runs'
import { z } from 'zod'

/** Jobs wait for answers most of the time, so several fit in the runner; the bound keeps them within its memory and its store's connections. */
const concurrencySchema = z.coerce.number().int().min(1).max(16).default(4)
/**
 * The search stage waits more than any other: a run that waits for a source that refused it holds its place for minutes, and the runs of bots that
 * do not use that source must not stand behind it (28.2). Its jobs hold little but a query and a wait, so it takes many.
 */
export const SEARCH_CONCURRENCY_DEFAULT = 24
const searchConcurrencySchema = z.coerce.number().int().min(1).max(64).default(SEARCH_CONCURRENCY_DEFAULT)

export const environmentSchema = z.object({
  /** The pooled connection (record 0003). */
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  /** The runner group this runner takes the bots of (record 0002); a second runner on another host or behind a proxy names another. */
  RUNNER_GROUP: runnerGroupSchema,
  RUNNER_HEALTH_PORT: portSchema.default(3002),
  /** How many jobs of each stage run at once (record 0002): a slow answer then holds one of them, not every bot's runs. */
  RUNNER_RUNS_CONCURRENCY: concurrencySchema,
  RUNNER_SEARCH_CONCURRENCY: searchConcurrencySchema,
  RUNNER_WRITING_CONCURRENCY: concurrencySchema,
  RUNNER_PUBLISHING_CONCURRENCY: concurrencySchema,
  /** The secrets (record 0008): the current public key, and the private keys, the retiring ones too, separated by commas; none refuses the runs that need a secret. */
  SECRETS_PUBLIC_KEY: z.string().default(''),
  SECRETS_PRIVATE_KEYS: z.string().default(''),
  ...runSettingsEnvironment,
  /** The clean-up of the records of the candidates of finished runs (I-116): off unless set, and the age in days it deletes past. */
  CANDIDATES_CLEANUP_ENABLED: z.enum(['true', 'false']).default('false'),
  CANDIDATES_CLEANUP_DAYS: z.coerce.number().int().positive().default(30),
  /** Tavily's API, which the search stage asks with each user's key. */
  TAVILY_API_URL: z.url().default('https://api.tavily.com'),
  /** Gemini's API and the names of its models, which the writing stage asks with each user's key; the second is asked when the first is not available. */
  GEMINI_API_URL: z.url().default('https://generativelanguage.googleapis.com'),
  GEMINI_MODEL: z.string().min(1).default('gemini-flash-lite-latest'),
  GEMINI_FALLBACK_MODEL: z.string().min(1).optional(),
  /** Telegram's Bot API, which the publishing stage calls with each bot's own token. */
  TELEGRAM_API_URL: z.url().default('https://api.telegram.org'),
  /** How long a message waits for Telegram's answer before it counts as unanswered, and so is never sent again. */
  TELEGRAM_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  /**
   * The service's own Telegram bot (record 0013), apart from the alarm's: its token is in the runners alone; empty, no runner polls it. One
   * runner polls its updates, by default those of the default group.
   */
  SERVICE_TELEGRAM_BOT_TOKEN: z.string().default(''),
  SERVICE_TELEGRAM_POLL: z.enum(['', 'on', 'off']).default(''),
  /** The site's address, which the bot's replies lead to. */
  SITE_URL: z.union([z.url(), z.literal('')]).default(''),
  /** The service's contact, which the bot gives a reader who writes to it (phase 27). */
  LEGAL_CONTACT_EMAIL: z.string().trim().default(''),
  /** Sentry's EU region for the errors of the code (record 0010), and the version that the image carries; with no address nothing is reported. */
  ...errorReportingEnvironment,
  SUPPORT_EMAIL: z.string().trim().default(''),
  LOG_LEVEL: logLevelSchema
})

/** The service's Telegram bot of this runner. */
export const serviceBotOf = (environment: z.infer<typeof environmentSchema>): ServiceBotSettings => ({
  apiUrl: environment.TELEGRAM_API_URL,
  token: environment.SERVICE_TELEGRAM_BOT_TOKEN,
  polls:
    environment.SERVICE_TELEGRAM_POLL === 'on' ||
    (environment.SERVICE_TELEGRAM_POLL === '' && environment.RUNNER_GROUP === DEFAULT_RUNNER_GROUP),
  siteUrl: environment.SITE_URL,
  contact: supportAddressOf(environment.SUPPORT_EMAIL, environment.LEGAL_CONTACT_EMAIL) ?? ''
})

/** The settings of the runs of this runner: the environment of the runs, and the age of the clean-up of the candidates while it is on. */
export function runSettingsOfRunner(environment: z.infer<typeof environmentSchema>): RunSettings {
  return {
    ...runSettingsOf(environment),
    ...(environment.CANDIDATES_CLEANUP_ENABLED === 'true' && {
      candidatesCleanupDays: environment.CANDIDATES_CLEANUP_DAYS
    })
  }
}

/** The setting of each stage, as the modules take it. */
export function stageConcurrencyOf(environment: z.infer<typeof environmentSchema>): StageConcurrency {
  return {
    [STAGE.Runs]: environment.RUNNER_RUNS_CONCURRENCY,
    [STAGE.Search]: environment.RUNNER_SEARCH_CONCURRENCY,
    [STAGE.Writing]: environment.RUNNER_WRITING_CONCURRENCY,
    [STAGE.Publishing]: environment.RUNNER_PUBLISHING_CONCURRENCY
  }
}
