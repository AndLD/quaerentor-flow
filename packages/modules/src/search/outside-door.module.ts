import { Global, Inject, Module, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common'
import { API_KEY_PROVIDER } from '@quaerentor/contracts'
import type { Logger, OutsideCounts, SecretCipher } from '@quaerentor/kernel'
import type { Database } from '../database/index.js'
import { DATABASE, LOGGER, OUTSIDE_SENDS, REDIS_URL, SECRET_CIPHER } from '../nest/index.js'
import { DATA_REQUESTS, DataRequests } from './application/data-requests.js'
import { OUTSIDE_COUNTS } from './application/outside-counts.js'
import { OUTSIDE_DOOR, type OutsideDoor } from './application/outside-door.js'
import { OUTSIDE_REQUESTS, OUTSIDE_TURN_WAIT_MS, OutsideRequests } from './application/outside-requests.js'
import { DataRequestsModule, REQUESTS_OVER } from './data-requests.module.js'
import { HtmlPageReader } from './infrastructure/data-requests/html-page-reader.js'
import { createOutsideDoor } from './infrastructure/outside/create-outside-door.js'
import type { RequestsOver } from './infrastructure/outside/remote-transport.js'
import { tavilyDoorSend } from './infrastructure/tavily/tavily-door-send.js'

/** The door and its counts are made together: one place builds both. */
const OUTSIDE_PARTS = Symbol('OutsideParts')

/**
 * The one door of the reads from outside of a process (record 0015, 28.1), with what goes through it: its turns and its counts are on the queue's Redis where the
 * process has one, and the fetching servers (28.4) are asked where it holds the key pair of the secrets, which opens theirs: the runner's, not the API's. Global, so that
 * every module that reads from outside finds the one door of the process (28.3); the key pool of the service sends Tavily's requests through it too.
 */
@Global()
@Module({
  imports: [DataRequestsModule],
  providers: [
    {
      provide: OUTSIDE_PARTS,
      useFactory: (
        requests: DataRequests,
        requestsOver: RequestsOver,
        database: Database,
        log: Logger,
        redisUrl: string | undefined,
        cipher: SecretCipher | undefined
      ) =>
        createOutsideDoor({
          requests,
          database,
          log,
          redisUrl,
          ...(cipher !== undefined && { requestsOver, cipher })
        }),
      inject: [
        DATA_REQUESTS,
        REQUESTS_OVER,
        DATABASE,
        LOGGER,
        { token: REDIS_URL, optional: true },
        { token: SECRET_CIPHER, optional: true }
      ]
    },
    { provide: OUTSIDE_DOOR, useFactory: ({ door }: { door: OutsideDoor }) => door, inject: [OUTSIDE_PARTS] },
    {
      provide: OUTSIDE_COUNTS,
      useFactory: ({ counts }: { counts: OutsideCounts }) => counts,
      inject: [OUTSIDE_PARTS]
    },
    {
      // The guarded requests of the service's own reads and of the users' data requests, each waiting its turn at its source
      provide: OUTSIDE_REQUESTS,
      useFactory: (door: OutsideDoor) =>
        new OutsideRequests(door, new HtmlPageReader(), { maxWaitMs: OUTSIDE_TURN_WAIT_MS }),
      inject: [OUTSIDE_DOOR]
    },
    {
      provide: OUTSIDE_SENDS,
      useFactory: (door: OutsideDoor) => ({ [API_KEY_PROVIDER.Tavily]: tavilyDoorSend(door) }),
      inject: [OUTSIDE_DOOR]
    }
  ],
  exports: [OUTSIDE_DOOR, OUTSIDE_COUNTS, OUTSIDE_REQUESTS, OUTSIDE_SENDS, DataRequestsModule]
})
export class OutsideDoorModule implements OnModuleInit, OnModuleDestroy {
  constructor(@Inject(OUTSIDE_PARTS) private readonly parts: { start(): void; close(): Promise<void> }) {}

  onModuleInit(): void {
    this.parts.start()
  }

  async onModuleDestroy(): Promise<void> {
    await this.parts.close()
  }
}
