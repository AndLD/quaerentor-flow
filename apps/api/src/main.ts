import { readEnvironment, systemClock } from '@news-bot/kernel'
import { createFileStorage, createIdentity } from '@news-bot/modules/accounts'
import { createDatabase, migrateDatabase } from '@news-bot/modules/database'
import { createLogger, NestLogger } from '@news-bot/modules/logging'
import { BullMqJobQueue } from '@news-bot/modules/queue'
import { BOTS, type Bots } from '@news-bot/modules/bots'
import { LIBRARY, type Library } from '@news-bot/modules/library'
import { PUBLICATIONS, type Publications } from '@news-bot/modules/publishing'
import { runSettingsOf } from '@news-bot/modules/runs'
import { HybridSecretEncrypter } from '@news-bot/modules/secrets'
import { createApp } from './create-app.js'
import { environmentSchema } from './environment.js'

const environment = readEnvironment(environmentSchema, process.env)
const logger = createLogger({ service: 'api', level: environment.LOG_LEVEL })

try {
  // The schema is brought up to date before anything is served (record 0003); the runner waits for it
  await migrateDatabase(environment.DIRECT_DATABASE_URL)
  const queue = new BullMqJobQueue(environment.REDIS_URL)
  const app = await createApp(
    { logger: new NestLogger(logger) },
    {
      isReady: () => queue.isReachable(),
      database: createDatabase(environment.DATABASE_URL),
      identity: createIdentity(environment),
      files: createFileStorage(environment),
      clock: systemClock,
      // The API holds the public key only: it encrypts a secret and can never open one (record 0008)
      encrypter:
        environment.SECRETS_PUBLIC_KEY === '' ? null : new HybridSecretEncrypter(environment.SECRETS_PUBLIC_KEY),
      telegramApiUrl: environment.TELEGRAM_API_URL,
      queue,
      runSettings: runSettingsOf(environment)
    }
  )
  // The queue mirrors the schedules of the store: a lost Redis is a restart (record 0004)
  await app.get<Bots>(BOTS).reconcileSchedules()
  await app.get<Publications>(PUBLICATIONS).scheduleMaintenance()
  await app.get<Library>(LIBRARY).scheduleChecks()
  await app.listen(environment.API_PORT)
} catch (error) {
  logger.error({ err: error }, 'The API could not start')
  process.exit(1)
}
