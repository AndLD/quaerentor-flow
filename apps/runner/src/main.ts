import { readEnvironment, systemClock } from '@quaerentor/kernel'
import { assertSchemaIsCurrent, createDatabase } from '@quaerentor/modules/database'
import { createLogger, NestLogger } from '@quaerentor/modules/logging'
import { BullMqJobQueue } from '@quaerentor/modules/queue'
import { runSettingsOf } from '@quaerentor/modules/runs'
import { HybridSecretCipher, MissingSecretKeys } from '@quaerentor/modules/secrets'
import { createRunner } from './create-runner.js'
import { environmentSchema, serviceBotOf, stageConcurrencyOf } from './environment.js'
import { startHealthServer } from './health-server.js'

const environment = readEnvironment(environmentSchema, process.env)
const logger = createLogger({ service: 'runner', level: environment.LOG_LEVEL })

try {
  // The runner never migrates: it refuses to start on a schema older than it needs, until the API has migrated (record 0003)
  const database = createDatabase(environment.DATABASE_URL)
  await assertSchemaIsCurrent(database)

  const queue = new BullMqJobQueue(environment.REDIS_URL)
  const keys = environment.SECRETS_PRIVATE_KEYS
  await createRunner(
    { logger: new NestLogger(logger) },
    {
      database,
      queue,
      clock: systemClock,
      cipher: keys === '' ? new MissingSecretKeys() : new HybridSecretCipher(environment.SECRETS_PUBLIC_KEY, keys),
      runSettings: runSettingsOf(environment),
      runnerGroup: environment.RUNNER_GROUP,
      stageConcurrency: stageConcurrencyOf(environment),
      logger,
      tavilyApiUrl: environment.TAVILY_API_URL,
      gemini: {
        apiUrl: environment.GEMINI_API_URL,
        model: environment.GEMINI_MODEL,
        fallbackModel: environment.GEMINI_FALLBACK_MODEL
      },
      telegramApiUrl: environment.TELEGRAM_API_URL,
      telegramTimeoutMs: environment.TELEGRAM_TIMEOUT_MS,
      serviceBot: serviceBotOf(environment)
    }
  )
  await startHealthServer(environment.RUNNER_HEALTH_PORT, () => queue.isReachable())
} catch (error) {
  logger.error({ err: error }, 'The runner could not start')
  process.exit(1)
}
