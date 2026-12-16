import { logLevelSchema, portSchema, runnerGroupSchema } from '@quaerentor/kernel'
import { runSettingsEnvironment } from '@quaerentor/modules/runs'
import { z } from 'zod'

export const environmentSchema = z.object({
  /** The pooled connection (record 0003). */
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  /** The runner group this runner takes the bots of (record 0002); a second runner on another host or behind a proxy names another. */
  RUNNER_GROUP: runnerGroupSchema,
  RUNNER_HEALTH_PORT: portSchema.default(3002),
  /** The secrets (record 0008): the current public key, and the private keys, the retiring ones too, separated by commas; none refuses the runs that need a secret. */
  SECRETS_PUBLIC_KEY: z.string().default(''),
  SECRETS_PRIVATE_KEYS: z.string().default(''),
  ...runSettingsEnvironment,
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
  LOG_LEVEL: logLevelSchema
})
