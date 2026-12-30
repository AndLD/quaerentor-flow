import type { Logger } from '@quaerentor/kernel'
import type { Database } from '../../../database/index.js'
import type { DataRequestSpec } from '../../application/data-requests.js'
import type { DataRequestAnswer } from '../../application/guarded-fetcher.js'
import { FailSafeTurns } from '../../application/fail-safe-turns.js'
import { OutsideDoor, UNOBSERVED } from '../../application/outside-door.js'
import { SourceLimits } from '../../application/outside-limits.js'
import { BuiltInTransport, OnlyTransport } from './built-in-transport.js'
import { InMemoryTurns, RedisTurns } from '../../../queue/index.js'
import { PrismaSourceLimits } from './prisma-source-limits.js'

/**
 * The door of a process: the limits from the store, the transport built in, and the turns on the queue's Redis, shared with the other processes,
 * or the turns of this process alone where the process has no Redis (a test's).
 */
export function createOutsideDoor(parts: {
  readonly requests: { fetch(spec: DataRequestSpec): Promise<DataRequestAnswer> }
  readonly database: Database
  readonly log: Logger
  readonly redisUrl: string | undefined
}): OutsideDoor {
  const own = new InMemoryTurns()
  return new OutsideDoor({
    limits: new SourceLimits(new PrismaSourceLimits(parts.database), parts.log),
    turns: parts.redisUrl === undefined ? own : new FailSafeTurns(new RedisTurns(parts.redisUrl), own, parts.log),
    choice: new OnlyTransport(new BuiltInTransport(parts.requests)),
    observer: UNOBSERVED
  })
}
