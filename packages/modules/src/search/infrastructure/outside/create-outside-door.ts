import type { FetcherStates, Logger, OutsideCounts, SecretCipher } from '@quaerentor/kernel'
import type { Database } from '../../../database/index.js'
import type { DataRequestSpec } from '../../application/data-requests.js'
import type { DataRequestAnswer } from '../../application/guarded-fetcher.js'
import { FailSafeTurns } from '../../application/fail-safe-turns.js'
import { CountingObserver } from '../../application/counting-observer.js'
import { OutsideDoor } from '../../application/outside-door.js'
import { SourceLimits } from '../../application/outside-limits.js'
import { FetchingChoice } from '../../application/fetching-choice.js'
import type { TransportChoice } from '../../application/outside-transport.js'
import { BuiltInTransport, OnlyTransport } from './built-in-transport.js'
import { PrismaFetchingServers } from './prisma-fetching-servers.js'
import { RemoteGuardedFetcher } from './remote-guarded-fetcher.js'
import { fetcherSecretPlace } from '../../domain/fetching-servers.js'
import { RemoteTransport, type RequestsOver } from './remote-transport.js'
import {
  InMemoryFetcherStates,
  InMemoryOutsideCounts,
  InMemoryTurns,
  RedisFetcherStates,
  RedisOutsideCounts,
  RedisTurns
} from '../../../queue/index.js'
import { PrismaSourceLimits } from './prisma-source-limits.js'

/**
 * The door of a process: the limits from the store, the transport built in, and the turns on the queue's Redis, shared with the other processes,
 * or the turns of this process alone where the process has no Redis (a test's). A process that holds the key pair of the secrets (the runner) also reads
 * the list of the fetching servers, and asks them for what the rules give them (28.4); one that holds none reads built in, whatever the list says. The counts of what comes of the requests go the same way, for the page of the admins (28.5).
 */
export function createOutsideDoor(parts: {
  readonly requests: { fetch(spec: DataRequestSpec): Promise<DataRequestAnswer> }
  readonly database: Database
  readonly log: Logger
  readonly redisUrl: string | undefined
  /** The main server's own guarded request, over the steps of a given fetcher: with the cipher, it makes the fetching servers usable. */
  readonly requestsOver?: RequestsOver
  readonly cipher?: SecretCipher
  /** The clock of the choice, which a test sets. */
  readonly now?: () => number
}): { door: OutsideDoor; counts: OutsideCounts; close(): Promise<void> } {
  const own = new InMemoryTurns()
  const counts = parts.redisUrl === undefined ? new InMemoryOutsideCounts() : new RedisOutsideCounts(parts.redisUrl)
  const shared = parts.redisUrl === undefined ? undefined : new RedisTurns(parts.redisUrl)
  const states = parts.redisUrl === undefined ? new InMemoryFetcherStates() : new RedisFetcherStates(parts.redisUrl)
  const door = new OutsideDoor({
    limits: new SourceLimits(new PrismaSourceLimits(parts.database), parts.log),
    turns: shared === undefined ? own : new FailSafeTurns(shared, own, parts.log),
    choice: createTransportChoice(parts, states),
    observer: new CountingObserver(counts),
    log: parts.log
  })
  return {
    door,
    counts,
    // The connections of the shared turns and counts end with the process that holds them
    close: async () => {
      if (counts instanceof RedisOutsideCounts) counts.close()
      if (states instanceof RedisFetcherStates) states.close()
      await shared?.close()
    }
  }
}

/** The choice of the transport of a process: the main server alone, or the list of the fetching servers where the process can use it (28.4). */
export function createTransportChoice(
  parts: Parameters<typeof createOutsideDoor>[0],
  states?: FetcherStates
): TransportChoice {
  const main = new BuiltInTransport(parts.requests)
  const { requestsOver, cipher } = parts
  if (requestsOver === undefined || cipher === undefined) return new OnlyTransport(main)
  return new FetchingChoice({
    store: new PrismaFetchingServers(parts.database),
    main,
    transportOf: (server) =>
      new RemoteTransport(
        server.publicAddress,
        new RemoteGuardedFetcher({
          address: server.address,
          secret: cipher.decrypt(server.sealedSecret, fetcherSecretPlace(server.name))
        }),
        requestsOver
      ),
    log: parts.log,
    ...(states !== undefined && { states }),
    ...(parts.now !== undefined && { now: parts.now })
  })
}
