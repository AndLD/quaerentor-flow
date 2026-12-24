import { Module } from '@nestjs/common'
import type { Clock, JobQueue, Logger } from '@quaerentor/kernel'
import { AccountsModule, API_KEYS, type ApiKeys, PrismaServiceKeySwitch } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, GEMINI_SETTINGS, JOB_QUEUE, LOGGER, RUN_SETTINGS } from '../nest/index.js'
import { PlansModule, USER_LIMITS, type UserLimits } from '../plans/index.js'
import { type RunSettings, testLimitsOf, withStoredTestLimits } from '../runs/index.js'
import { RUN_KEYS, type RunKeys, RunKeysModule } from '../service-keys/index.js'
import { TEST_MODE, type TestMode, TestModeModule, testModeClosures } from '../test-mode/index.js'
import { GeminiModels, type GeminiSettings } from '../writing/index.js'
import { BOT_IDEAS, BotIdeas } from './application/bot-ideas.js'
import { MAKE_BOT_IDEA, MakeBotIdea } from './application/make-bot-idea.js'
import { PrismaBotIdeaRepository } from './infrastructure/prisma-bot-idea-repository.js'
import { BOT_IDEA_STORE, BotIdeasConsumer } from './interfaces/bot-ideas.consumer.js'
import { BotIdeasController } from './interfaces/bot-ideas.controller.js'

/** The API's part of a bot set up from a sentence (task 21.9). */
@Module({
  imports: [AccountsModule, PlansModule, TestModeModule],
  controllers: [BotIdeasController],
  providers: [
    {
      provide: BOT_IDEAS,
      useFactory: (
        database: Database,
        keys: ApiKeys,
        testMode: TestMode,
        plans: UserLimits,
        queue: JobQueue,
        settings: RunSettings,
        clock: Clock
      ) =>
        new BotIdeas(
          new PrismaBotIdeaRepository(database),
          keys,
          testMode,
          plans,
          queue,
          () => testLimitsOf(withStoredTestLimits(database, settings)),
          clock,
          new PrismaServiceKeySwitch(database)
        ),
      inject: [DATABASE, API_KEYS, TEST_MODE, USER_LIMITS, JOB_QUEUE, RUN_SETTINGS, CLOCK]
    }
  ]
})
export class BotIdeasModule {}

/** The runner's part: the request of the model, on the user's own key or the service's. */
@Module({
  imports: [RunKeysModule],
  providers: [
    {
      provide: MAKE_BOT_IDEA,
      useFactory: (database: Database, keys: RunKeys, settings: GeminiSettings, clock: Clock, log: Logger) =>
        new MakeBotIdea(
          new PrismaBotIdeaRepository(database),
          keys,
          new GeminiModels(settings, log, clock),
          testModeClosures(database),
          log
        ),
      inject: [DATABASE, RUN_KEYS, GEMINI_SETTINGS, CLOCK, LOGGER]
    },
    {
      provide: BOT_IDEA_STORE,
      useFactory: (database: Database) => new PrismaBotIdeaRepository(database),
      inject: [DATABASE]
    },
    BotIdeasConsumer
  ]
})
export class BotIdeasRunnerModule {}
