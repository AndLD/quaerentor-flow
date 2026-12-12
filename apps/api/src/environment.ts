import { logLevelSchema, portSchema } from '@news-bot/kernel'
import { runSettingsEnvironment } from '@news-bot/modules/runs'
import { z } from 'zod'

export const environmentSchema = z.object({
  API_PORT: portSchema.default(3001),
  /** The pooled connection of the queries, and the direct one of the migrations (record 0003). */
  DATABASE_URL: z.url(),
  DIRECT_DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  /** The users' access tokens until the identity provider comes (12.1): `<user id>:<token>`, separated by commas; none refuses every request. */
  API_ACCESS_TOKENS: z.string().default(''),
  /** The public key of the secrets (record 0008), `<key id>.<X25519 key>.<ML-KEM-768 key>`; empty refuses to save a token or a key. */
  SECRETS_PUBLIC_KEY: z.string().default(''),
  /** Telegram's Bot API, which checks a destination's token when it is saved. */
  TELEGRAM_API_URL: z.url().default('https://api.telegram.org'),
  ...runSettingsEnvironment,
  LOG_LEVEL: logLevelSchema
})
