import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import type { Clock, JobQueue, Logger } from '@quaerentor/kernel'
import { USER_KEYS, type UserKeys, UserKeysModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, GEMINI_SETTINGS, JOB_QUEUE, LOGGER } from '../nest/index.js'
import { DATA_REQUESTS, type DataRequests, SearchSourcesModule } from '../search/index.js'
import { GeminiModels, type GeminiSettings } from '../writing/index.js'
import { CheckFeeds } from './application/check-feeds.js'
import { LIBRARY, Library } from './application/library.js'
import { ProposeTags } from './application/propose-tags.js'
import { CHECK_FEEDS, PROPOSE_TAGS } from './application/tokens.js'
import { GuardedFeedProbe } from './infrastructure/guarded-feed-probe.js'
import { PrismaLibraryRepository } from './infrastructure/prisma-library-repository.js'
import { LibraryConsumer } from './interfaces/library.consumer.js'

/** The API's part of the library: the facade that adds, reviews and suggests the sources, and the schedule of the check of the feeds. */
@Module({
  providers: [
    {
      provide: LIBRARY,
      useFactory: (database: Database, queue: JobQueue, clock: Clock) =>
        new Library(new PrismaLibraryRepository(database), queue, clock, randomUUID),
      inject: [DATABASE, JOB_QUEUE, CLOCK]
    }
  ],
  exports: [LIBRARY]
})
export class LibraryModule {}

/** The runner's part of the library (record 0002): the check of the feeds and the tags of a new entry, the consumer of the library's queue. */
@Module({
  imports: [UserKeysModule, SearchSourcesModule],
  providers: [
    {
      provide: CHECK_FEEDS,
      useFactory: (database: Database, requests: DataRequests, clock: Clock, log: Logger) =>
        new CheckFeeds(new PrismaLibraryRepository(database), new GuardedFeedProbe(requests), clock, log),
      inject: [DATABASE, DATA_REQUESTS, CLOCK, LOGGER]
    },
    {
      provide: PROPOSE_TAGS,
      useFactory: (database: Database, keys: UserKeys, settings: GeminiSettings, clock: Clock, log: Logger) =>
        new ProposeTags(
          new PrismaLibraryRepository(database),
          keys,
          new GeminiModels(settings, log, clock),
          clock,
          log
        ),
      inject: [DATABASE, USER_KEYS, GEMINI_SETTINGS, CLOCK, LOGGER]
    },
    LibraryConsumer
  ]
})
export class LibraryRunnerModule {}
