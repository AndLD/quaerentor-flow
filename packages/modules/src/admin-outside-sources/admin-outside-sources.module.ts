import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, REDIS_URL } from '../nest/index.js'
import {
  InMemoryFetcherStates,
  InMemoryOutsideCounts,
  InMemoryTurns,
  RedisFetcherStates,
  RedisOutsideCounts,
  RedisTurns
} from '../queue/index.js'
import { PrismaFetchingServers, PrismaSourceLimits } from '../search/index.js'
import { OUTSIDE_SOURCES_ADMIN, OutsideSourcesAdmin } from './application/outside-sources-admin.js'
import { AdminOutsideSourcesController } from './interfaces/admin-outside-sources.controller.js'

/**
 * The outside sources in the admin area (task 28.5). The counts, the turns and the state of the fetching servers are read from the queue's Redis, where the
 * runners write them; a process with no Redis (a test's) reads its own memory, which holds none of theirs.
 */
@Module({
  controllers: [AdminOutsideSourcesController],
  providers: [
    {
      provide: OUTSIDE_SOURCES_ADMIN,
      useFactory: (database: Database, clock: Clock, redisUrl: string | undefined) =>
        new OutsideSourcesAdmin(
          new PrismaSourceLimits(database),
          new PrismaFetchingServers(database),
          redisUrl === undefined ? new InMemoryOutsideCounts() : new RedisOutsideCounts(redisUrl),
          redisUrl === undefined ? new InMemoryTurns() : new RedisTurns(redisUrl),
          redisUrl === undefined ? new InMemoryFetcherStates() : new RedisFetcherStates(redisUrl),
          clock
        ),
      inject: [DATABASE, CLOCK, { token: REDIS_URL, optional: true }]
    }
  ]
})
export class AdminOutsideSourcesModule {}
