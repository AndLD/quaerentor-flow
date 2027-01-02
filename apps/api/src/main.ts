import { readEnvironment, REPORT_PART, REPORT_PLACE, systemClock } from '@quaerentor/kernel'
import { ACCOUNT_ERASURE, type AccountErasure } from '@quaerentor/modules/account-data'
import {
  createFileStorage,
  createIdentity,
  ownerOf,
  signUpLimitsOf,
  supportAddressOf
} from '@quaerentor/modules/accounts'
import { createErrorReporter, reportProcessFailures } from '@quaerentor/modules/errors'
import { createDatabase, migrateDatabase } from '@quaerentor/modules/database'
import { createLogger, NestLogger } from '@quaerentor/modules/logging'
import { createAlarmChannel, createEmailSender, emailEventsOf } from '@quaerentor/modules/notifications'
import {
  ADMIN_WATCH,
  type AdminWatch,
  RESOURCE_SAMPLER,
  type ResourceSampler
} from '@quaerentor/modules/admin-dashboard'
import { BullMqJobQueue, KEY_PREFIX, RedisResourceSamples } from '@quaerentor/modules/queue'
import { BOTS, type Bots } from '@quaerentor/modules/bots'
import { BILLING_JOBS, type BillingJobs, createPaymentGateways } from '@quaerentor/modules/billing'
import { LIBRARY, type Library } from '@quaerentor/modules/library'
import { PUBLICATIONS, type Publications } from '@quaerentor/modules/publishing'
import { AddressLimit, addressLimitsOf, proxyTrustOf } from '@quaerentor/modules/http'
import { runSettingsOf } from '@quaerentor/modules/runs'
import { HybridSecretEncrypter } from '@quaerentor/modules/secrets'
import { createApp } from './create-app.js'
import { environmentSchema } from './environment.js'
import { keyCheckOf } from '@quaerentor/modules/search'

const environment = readEnvironment(environmentSchema, process.env)
const logger = createLogger({ service: 'api', level: environment.LOG_LEVEL })
const reporter = createErrorReporter(environment, REPORT_PART.Api)
reportProcessFailures(reporter, logger)

try {
  // The route of SES's events is refused before anything starts when it would be open to any message the address's password lets in (I-180)
  const emailEvents = emailEventsOf({
    secret: environment.EMAIL_EVENTS_SECRET,
    topicArn: environment.EMAIL_EVENTS_TOPIC_ARN,
    region: environment.SES_REGION
  })
  // The schema is brought up to date before anything is served (record 0003); the runner waits for it
  await migrateDatabase(environment.DIRECT_DATABASE_URL)
  const queue = new BullMqJobQueue(environment.REDIS_URL, KEY_PREFIX, undefined, reporter)
  const app = await createApp(
    { logger: new NestLogger(logger) },
    {
      isReady: () => queue.isReachable(),
      database: createDatabase(environment.DATABASE_URL),
      identity: createIdentity(environment),
      files: createFileStorage(environment),
      clock: systemClock,
      log: logger,
      reporter,
      // The API holds the public key only: it encrypts a secret and can never open one (record 0008)
      encrypter:
        environment.SECRETS_PUBLIC_KEY === '' ? null : new HybridSecretEncrypter(environment.SECRETS_PUBLIC_KEY),
      telegramApiUrl: environment.TELEGRAM_API_URL,
      serviceBotName: environment.SERVICE_TELEGRAM_BOT_NAME,
      legalOwner: ownerOf(
        environment.LEGAL_OPERATOR_NAME,
        environment.LEGAL_CONTACT_EMAIL,
        environment.LEGAL_OPERATOR_ADDRESS
      ),
      supportAddress: supportAddressOf(environment.SUPPORT_EMAIL, environment.LEGAL_CONTACT_EMAIL),
      signUpLimits: signUpLimitsOf(environment),
      proxies: proxyTrustOf(environment),
      addressLimit: new AddressLimit(systemClock, addressLimitsOf(environment)),
      keyCheck: keyCheckOf({
        tavilyApiUrl: environment.TAVILY_API_URL,
        geminiApiUrl: environment.GEMINI_API_URL
      }),
      queue,
      redisUrl: environment.REDIS_URL,
      samples: new RedisResourceSamples(environment.REDIS_URL, KEY_PREFIX),
      runSettings: runSettingsOf(environment),
      alarms: createAlarmChannel(
        {
          token: environment.ALARM_TELEGRAM_TOKEN,
          chatId: environment.ALARM_TELEGRAM_CHAT,
          apiUrl: environment.TELEGRAM_API_URL,
          siteUrl: environment.SITE_URL ?? ''
        },
        logger
      ),
      emails: createEmailSender({
        from: environment.EMAIL_FROM,
        region: environment.SES_REGION,
        configurationSet: environment.SES_CONFIGURATION_SET,
        siteUrl: environment.SITE_URL ?? '',
        accessKeyId: environment.SES_ACCESS_KEY_ID,
        secretAccessKey: environment.SES_SECRET_ACCESS_KEY
      }),
      siteUrl: environment.SITE_URL ?? '',
      emailEventsSecret: emailEvents.secret,
      emailEventsTopic: emailEvents.topicArn,
      // One of a store's two values without the other, or a key in the other store's place, is refused here, before anything starts
      gateways: createPaymentGateways(environment)
    }
  )
  // The queue mirrors the schedules of the store: a lost Redis is a restart (record 0004)
  await app.get<Bots>(BOTS).reconcileSchedules()
  await app.get<Publications>(PUBLICATIONS).scheduleMaintenance()
  await app.get<Library>(LIBRARY).scheduleChecks()
  await app.get<AccountErasure>(ACCOUNT_ERASURE).scheduleErasure()
  await app.get<AdminWatch>(ADMIN_WATCH).schedule()
  await app.get<BillingJobs>(BILLING_JOBS).schedule()
  app.get<ResourceSampler>(RESOURCE_SAMPLER).start()
  await app.listen(environment.API_PORT)
} catch (error) {
  logger.error({ err: error }, 'The API could not start')
  reporter.report(error, REPORT_PLACE.Process)
  await reporter.flush()
  process.exit(1)
}
