import { randomUUID } from 'node:crypto'
import { Global, Module } from '@nestjs/common'
import type { Clock, Notifier } from '@quaerentor/kernel'
import { SNAPSHOT_FOLLOWER } from '../bot-versions/index.js'
import type { Database } from '../database/index.js'
import { LibraryRunnerModule, PUBLIC_SOURCES, type PublicSources } from '../library/index.js'
import { CLOCK, DATABASE, NOTIFIER } from '../nest/index.js'
import { PlansRunnerModule, USER_LIMITS, type UserLimits } from '../plans/index.js'
import { USER_TAG_READER, type UserTagReader, UserTagsRunnerModule } from '../user-tags/index.js'
import { AutomaticUpdate } from './application/automatic-update.js'
import { ReviewRules } from './application/review-rules.js'
import { PrismaBotsLibraryStore } from './infrastructure/prisma-bots-library-store.js'
import { PrismaReviewSettingsStore } from './infrastructure/prisma-review-settings-store.js'

/**
 * The runner's part of the bots library (I-203): the update of a public snapshot by itself, which the code that makes an automatic version of a bot asks for
 * after it (the finding of a site, the clearing of a run). It is global, as the library and the publishing declare what they ask and the bots library
 * gives it: they never import it.
 */
@Global()
@Module({
  imports: [LibraryRunnerModule, PlansRunnerModule, UserTagsRunnerModule],
  providers: [
    {
      provide: SNAPSHOT_FOLLOWER,
      useFactory: (
        database: Database,
        sources: PublicSources,
        clock: Clock,
        tags: UserTagReader,
        limits: UserLimits,
        notifier: Notifier
      ) =>
        new AutomaticUpdate(
          new PrismaBotsLibraryStore(database),
          sources,
          clock,
          new ReviewRules(new PrismaReviewSettingsStore(database), tags, limits, clock, randomUUID),
          notifier
        ),
      inject: [DATABASE, PUBLIC_SOURCES, CLOCK, USER_TAG_READER, USER_LIMITS, NOTIFIER]
    }
  ],
  exports: [SNAPSHOT_FOLLOWER]
})
export class BotsLibraryRunnerModule {}
