import { Module } from '@nestjs/common'
import type { ApiKeyProvider } from '@quaerentor/contracts'
import type { Clock, Logger, SecretCipher } from '@quaerentor/kernel'
import { USER_KEYS, type UserKeys, UserKeysModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, LOGGER, OUTSIDE_SENDS, RUN_SETTINGS, SECRET_CIPHER } from '../nest/index.js'
import { type RunSettings, testLimitsOf, withStoredTestLimits } from '../runs/index.js'
import type { KeyedRequests } from './application/keyed-requests.js'
import { RUN_KEYS, RunKeys } from './application/run-keys.js'
import { SERVICE_KEY_POOL, ServiceKeyPool } from './application/service-key-pool.js'
import { keyedFetch } from './infrastructure/keyed-fetch.js'
import { PrismaServiceKeyRepository } from './infrastructure/prisma-service-key-repository.js'

/** The runner's keys of a run (record 0013): the user's own, and for a test run the service's. */
@Module({
  imports: [UserKeysModule],
  providers: [
    {
      provide: SERVICE_KEY_POOL,
      useFactory: (database: Database, cipher: SecretCipher, clock: Clock, log: Logger, settings: RunSettings) =>
        new ServiceKeyPool(
          new PrismaServiceKeyRepository(database),
          cipher,
          clock,
          log,
          async () => (await testLimitsOf(withStoredTestLimits(database, settings))).keptForTestsPercent
        ),
      inject: [DATABASE, SECRET_CIPHER, CLOCK, LOGGER, RUN_SETTINGS]
    },
    {
      provide: RUN_KEYS,
      useFactory: (
        users: UserKeys,
        pool: ServiceKeyPool,
        sends: Partial<Record<ApiKeyProvider, KeyedRequests>> | undefined
      ) => new RunKeys(users, pool, (provider, use) => keyedFetch(pool, provider, sends?.[provider], use)),
      inject: [USER_KEYS, SERVICE_KEY_POOL, { token: OUTSIDE_SENDS, optional: true }]
    }
  ],
  exports: [RUN_KEYS, SERVICE_KEY_POOL]
})
export class RunKeysModule {}
