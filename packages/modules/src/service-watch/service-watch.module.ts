import { Module } from '@nestjs/common'
import type { Clock, JobQueue, Logger, Notifier, SecretCipher } from '@quaerentor/kernel'
import { BOTS, type Bots, BotsRunnerModule, DigestChats, PrismaDigestBots } from '../bots/index.js'
import { createReaderRule } from '../readers/index.js'
import type { Database } from '../database/index.js'
import {
  CLOCK,
  DATABASE,
  GEMINI_SETTINGS,
  JOB_QUEUE,
  LOGGER,
  NOTIFIER,
  SECRET_CIPHER,
  SERVICE_BOT_SETTINGS,
  type ServiceBotSettings,
  TAVILY_API_URL
} from '../nest/index.js'
import { keyCheckOf } from '../search/index.js'
import { HttpBotApi } from '../service-bot/index.js'
import { createServiceKeyRepository } from '../service-keys/index.js'
import type { GeminiSettings } from '../writing/index.js'
import { SERVICE_WATCH, ServiceWatch } from './application/service-watch.js'
import { PrismaServiceCheckStore } from './infrastructure/prisma-service-check-store.js'
import { ServiceWatchConsumer } from './interfaces/service-watch.consumer.js'

/** The runner's look at the service's own keys and Telegram bot (task 21.7). */
@Module({
  imports: [BotsRunnerModule],
  providers: [
    {
      provide: SERVICE_WATCH,
      useFactory: (
        database: Database,
        cipher: SecretCipher,
        tavilyApiUrl: string,
        gemini: GeminiSettings,
        bot: ServiceBotSettings,
        notifier: Notifier,
        queue: JobQueue,
        clock: Clock,
        log: Logger,
        bots: Bots
      ) =>
        new ServiceWatch(
          createServiceKeyRepository(database),
          cipher,
          keyCheckOf({ tavilyApiUrl, geminiApiUrl: gemini.apiUrl }),
          bot.token === '' ? null : new HttpBotApi(bot.apiUrl, bot.token),
          new PrismaServiceCheckStore(database),
          notifier,
          queue,
          clock,
          log,
          new DigestChats(new PrismaDigestBots(database), bots, notifier, clock, (ownerId) =>
            createReaderRule(database, clock).allows(ownerId)
          )
        ),
      inject: [
        DATABASE,
        SECRET_CIPHER,
        TAVILY_API_URL,
        GEMINI_SETTINGS,
        SERVICE_BOT_SETTINGS,
        NOTIFIER,
        JOB_QUEUE,
        CLOCK,
        LOGGER,
        BOTS
      ]
    },
    ServiceWatchConsumer
  ]
})
export class ServiceWatchModule {}
