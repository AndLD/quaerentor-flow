import { Module } from '@nestjs/common'
import type { Clock, Logger, SecretCipher } from '@quaerentor/kernel'
import { USER_KEYS, type UserKeys, UserKeysModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, LOGGER, SECRET_CIPHER } from '../nest/index.js'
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
      useFactory: (database: Database, cipher: SecretCipher, clock: Clock, log: Logger) =>
        new ServiceKeyPool(new PrismaServiceKeyRepository(database), cipher, clock, log),
      inject: [DATABASE, SECRET_CIPHER, CLOCK, LOGGER]
    },
    {
      provide: RUN_KEYS,
      useFactory: (users: UserKeys, pool: ServiceKeyPool) =>
        new RunKeys(users, pool, (provider) => keyedFetch(pool, provider)),
      inject: [USER_KEYS, SERVICE_KEY_POOL]
    }
  ],
  exports: [RUN_KEYS, SERVICE_KEY_POOL]
})
export class RunKeysModule {}
