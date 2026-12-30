import { Module } from '@nestjs/common'
import type { Clock, OutsideCounts, SecretEncrypter } from '@quaerentor/kernel'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, REDIS_URL, SECRET_ENCRYPTER } from '../nest/index.js'
import {
  InMemoryFetcherChecks,
  InMemoryFetcherLoad,
  InMemoryFetcherStates,
  InMemoryOutsideCounts,
  RedisFetcherChecks,
  RedisFetcherLoad,
  RedisFetcherStates,
  RedisOutsideCounts
} from '../queue/index.js'
import { PrismaFetchingServers } from '../search/index.js'
import { FETCHING_SERVERS_ADMIN, FetchingServersAdmin } from './application/fetching-servers-admin.js'
import { AdminFetchingServersController } from './interfaces/admin-fetching-servers.controller.js'

/**
 * The fetching servers in the admin area (task 28.10). This process holds the public key and no private one, so it seals the secrets it makes and never opens one: a check is handed to
 * a runner over the queue's Redis, and what the runners record of the servers (whether they answer, how many requests they have not finished, what they did) is read from it.
 * A process with no Redis (a test's) reads its own memory, where no runner serves a check.
 */
@Module({
  controllers: [AdminFetchingServersController],
  providers: [
    {
      provide: FETCHING_SERVERS_ADMIN,
      useFactory: (
        database: Database,
        encrypter: SecretEncrypter | null,
        clock: Clock,
        redisUrl: string | undefined
      ): FetchingServersAdmin => {
        const counts: OutsideCounts =
          redisUrl === undefined ? new InMemoryOutsideCounts() : new RedisOutsideCounts(redisUrl)
        return new FetchingServersAdmin({
          store: new PrismaFetchingServers(database),
          encrypter,
          checks: redisUrl === undefined ? new InMemoryFetcherChecks() : new RedisFetcherChecks(redisUrl),
          states: redisUrl === undefined ? new InMemoryFetcherStates() : new RedisFetcherStates(redisUrl),
          load: redisUrl === undefined ? new InMemoryFetcherLoad() : new RedisFetcherLoad(redisUrl),
          counts,
          clock
        })
      },
      inject: [DATABASE, SECRET_ENCRYPTER, CLOCK, { token: REDIS_URL, optional: true }]
    }
  ]
})
export class AdminFetchingServersModule {}
