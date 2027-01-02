import { type DynamicModule, Module } from '@nestjs/common'
import {
  CLOCK,
  DATABASE,
  GEMINI_SETTINGS,
  JOB_QUEUE,
  QueueAtShutdown,
  LOGGER,
  REDIS_URL,
  RUN_SETTINGS,
  RUNNER_GROUP,
  SECRET_CIPHER,
  SERVICE_BOT_SETTINGS,
  STAGE_CONCURRENCY,
  TAVILY_API_URL,
  TELEGRAM_API_URL,
  TELEGRAM_TIMEOUT_MS
} from '@quaerentor/modules/nest'
import { BotsLibraryRunnerModule } from '@quaerentor/modules/bots-library'
import { LibraryRunnerModule } from '@quaerentor/modules/library'
import { PublishingRunnerModule } from '@quaerentor/modules/publishing'
import { RunsRunnerModule } from '@quaerentor/modules/runs'
import { SearchModule } from '@quaerentor/modules/search'
import { WritingModule } from '@quaerentor/modules/writing'
import { NotificationsRunnerModule } from '@quaerentor/modules/notifications'
import { ServiceBotRunnerModule } from '@quaerentor/modules/service-bot'
import { TelegramBotsRunnerModule } from '@quaerentor/modules/telegram-bots'
import { BotIdeasRunnerModule } from '@quaerentor/modules/bot-ideas'
import { TestModeRunnerModule, TopicGateModule } from '@quaerentor/modules/test-mode'
import { ServiceWatchModule } from '@quaerentor/modules/service-watch'
import { incidentReporterProvider } from '@quaerentor/modules/support'
import type { RunnerServices } from './services.js'

/** The runner's composition: the modules whose queue consumers are the stages of a run (record 0002). */
@Module({
  imports: [
    NotificationsRunnerModule,
    RunsRunnerModule,
    TopicGateModule,
    SearchModule,
    WritingModule,
    PublishingRunnerModule,
    LibraryRunnerModule,
    BotsLibraryRunnerModule,
    ServiceBotRunnerModule,
    TelegramBotsRunnerModule,
    TestModeRunnerModule,
    BotIdeasRunnerModule,
    ServiceWatchModule
  ]
})
export class AppModule {
  /** The services of the process, given to every module. */
  static register(services: RunnerServices): DynamicModule {
    const { database, queue, clock, cipher, runSettings, runnerGroup, logger, tavilyApiUrl, gemini, telegramApiUrl } =
      services
    const { telegramTimeoutMs, stageConcurrency, serviceBot, redisUrl } = services
    const providers = [
      { provide: DATABASE, useValue: database },
      { provide: JOB_QUEUE, useValue: queue },
      { provide: CLOCK, useValue: clock },
      { provide: SECRET_CIPHER, useValue: cipher },
      { provide: RUN_SETTINGS, useValue: runSettings },
      { provide: RUNNER_GROUP, useValue: runnerGroup },
      { provide: STAGE_CONCURRENCY, useValue: stageConcurrency },
      { provide: LOGGER, useValue: logger },
      { provide: TAVILY_API_URL, useValue: tavilyApiUrl },
      { provide: GEMINI_SETTINGS, useValue: gemini },
      { provide: TELEGRAM_API_URL, useValue: telegramApiUrl },
      { provide: SERVICE_BOT_SETTINGS, useValue: serviceBot },
      { provide: TELEGRAM_TIMEOUT_MS, useValue: telegramTimeoutMs },
      { provide: REDIS_URL, useValue: redisUrl },
      // The reporter of incidents (task 18.3): the runs and stages tell of their failures by it, and of the dead letters of this runner's queues
      incidentReporterProvider
    ]
    return {
      module: AppModule,
      global: true,
      providers: [...providers, QueueAtShutdown],
      exports: providers.map((provider) => provider.provide)
    }
  }
}
