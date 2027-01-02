import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import {
  type Clock,
  type IncidentReporter,
  type JobQueue,
  NO_INCIDENTS,
  type Notifier,
  type ReaderFeed
} from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import { BOTS, type Bots, BotsModule, BotsRunnerModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import { PlansModule, PlansRunnerModule, USER_LIMITS, type UserLimits } from '../plans/index.js'
import { CLOCK, DATABASE, INCIDENT_REPORTER, JOB_QUEUE, NOTIFIER, RUN_SETTINGS } from '../nest/index.js'
import { READER_FEED, readerFeedProvider } from '../readers/index.js'
import { RUNS, Runs, type RunSettings } from './application/runs.js'
import { createTestPostAudience, TEST_POST_AUDIENCE } from './application/test-post-audience.js'
import { PrismaRunRepository } from './infrastructure/prisma-run-repository.js'
import { withStoredTestLimits } from './infrastructure/stored-test-limits.js'
import { RunStartConsumer } from './interfaces/run-start.consumer.js'
import { ChannelTestController, ChannelTestReadersController, RunsController } from './interfaces/runs.controller.js'

/** The facade of the runs, which both processes take. */
const runsProvider = {
  provide: RUNS,
  useFactory: (
    database: Database,
    bots: Bots,
    queue: JobQueue,
    clock: Clock,
    settings: RunSettings,
    limits: UserLimits,
    notifier: Notifier,
    readers: ReaderFeed,
    incidents: IncidentReporter | undefined
  ): Runs =>
    new Runs(
      new PrismaRunRepository(database, readers),
      bots,
      queue,
      clock,
      randomUUID,
      withStoredTestLimits(database, settings),
      limits,
      notifier,
      incidents ?? NO_INCIDENTS
    ),
  // The composition root gives the reporter of incidents; a test's module that gives none reports nowhere
  inject: [
    DATABASE,
    BOTS,
    JOB_QUEUE,
    CLOCK,
    RUN_SETTINGS,
    USER_LIMITS,
    NOTIFIER,
    READER_FEED,
    { token: INCIDENT_REPORTER, optional: true }
  ]
}

/** How many readers a test post of a digest reaches, for the line beside its button (I-238). */
const testPostAudienceProvider = {
  provide: TEST_POST_AUDIENCE,
  useFactory: createTestPostAudience,
  inject: [DATABASE, READER_FEED]
}

/** The API's part of the runs: "run now" and a bot's list of runs. */
@Module({
  imports: [AccountsModule, BotsModule, PlansModule],
  controllers: [RunsController, ChannelTestController, ChannelTestReadersController],
  providers: [runsProvider, readerFeedProvider, testPostAudienceProvider],
  exports: [RUNS]
})
export class RunsModule {}

/** The runner's part of the runs: the starts of the scheduled runs, and the facade its stages move a run by. */
@Module({
  imports: [BotsRunnerModule, PlansRunnerModule],
  providers: [runsProvider, readerFeedProvider, RunStartConsumer],
  exports: [RUNS]
})
export class RunsRunnerModule {}
