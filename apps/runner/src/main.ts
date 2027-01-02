import { readEnvironment, REPORT_PART, REPORT_PLACE, systemClock } from '@quaerentor/kernel'
import { assertSchemaIsCurrent, createDatabase } from '@quaerentor/modules/database'
import { createErrorReporter, reportProcessFailures } from '@quaerentor/modules/errors'
import { createLogger, NestLogger } from '@quaerentor/modules/logging'
import { BullMqJobQueue, KEY_PREFIX } from '@quaerentor/modules/queue'
import { HybridSecretCipher, MissingSecretKeys } from '@quaerentor/modules/secrets'
import { moveStoredSecrets } from './bind-secrets.js'
import { createRunner } from './create-runner.js'
import { environmentSchema, runSettingsOfRunner, serviceBotOf, stageConcurrencyOf } from './environment.js'
import { startHealthServer } from './health-server.js'

const environment = readEnvironment(environmentSchema, process.env)
const logger = createLogger({ service: 'runner', level: environment.LOG_LEVEL })
const reporter = createErrorReporter(environment, REPORT_PART.Runner)
reportProcessFailures(reporter, logger)

try {
  // The runner never migrates: it refuses to start on a schema older than it needs, until the API has migrated (record 0003)
  const database = createDatabase(environment.DATABASE_URL)
  await assertSchemaIsCurrent(database)

  const queue = new BullMqJobQueue(environment.REDIS_URL, KEY_PREFIX, undefined, reporter)
  const keys = environment.SECRETS_PRIVATE_KEYS
  if (keys !== '') {
    // Before any run: a key kept before 22.2 is bound to the origins of its requests, and until then a run leaves out the item that uses it. A failure here
    // leaves those items out and stops nothing else, and the next start tries again
    try {
      await moveStoredSecrets(database, new HybridSecretCipher(environment.SECRETS_PUBLIC_KEY, keys), logger)
    } catch (error) {
      logger.error({ err: error }, 'The keys of the data requests could not be bound to their origins')
    }
  }
  await createRunner(
    { logger: new NestLogger(logger) },
    {
      database,
      queue,
      clock: systemClock,
      cipher: keys === '' ? new MissingSecretKeys() : new HybridSecretCipher(environment.SECRETS_PUBLIC_KEY, keys),
      runSettings: runSettingsOfRunner(environment),
      runnerGroup: environment.RUNNER_GROUP,
      stageConcurrency: stageConcurrencyOf(environment),
      logger,
      tavilyApiUrl: environment.TAVILY_API_URL,
      gemini: {
        apiUrl: environment.GEMINI_API_URL,
        model: environment.GEMINI_MODEL,
        fallbackModel: environment.GEMINI_FALLBACK_MODEL
      },
      redisUrl: environment.REDIS_URL,
      telegramApiUrl: environment.TELEGRAM_API_URL,
      telegramTimeoutMs: environment.TELEGRAM_TIMEOUT_MS,
      serviceBot: serviceBotOf(environment)
    }
  )
  await startHealthServer(environment.RUNNER_HEALTH_PORT, () => queue.isReachable())
} catch (error) {
  logger.error({ err: error }, 'The runner could not start')
  reporter.report(error, REPORT_PLACE.Process)
  await reporter.flush()
  process.exit(1)
}
