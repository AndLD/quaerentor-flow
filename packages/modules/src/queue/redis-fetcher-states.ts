import { Redis } from 'ioredis'
import type { FetcherState, FetcherStates } from '@quaerentor/kernel'
import { KEY_PREFIX } from './key-prefix.js'

const COMMAND_TIMEOUT_MS = 2000
/** A state not seen for this long is forgotten: a server that was taken out of the list leaves by itself. */
const KEPT_SECONDS = 24 * 3600
/** A process writes a state that did not change at most this often. */
export const STATE_WRITE_EVERY_MS = 30_000

/**
 * The state of the fetching servers on the queue's Redis (28.5): one hash, a field for each server, written by the processes that ask them (the runners) and read by the
 * admin area. A process writes when what it saw changed, and otherwise once in a while; a state that cannot be written is lost and never fails a request.
 */
export class RedisFetcherStates implements FetcherStates {
  private readonly connection: Redis
  private readonly seen = new Map<string, FetcherState & { wrote: number }>()

  constructor(
    url: string,
    private readonly prefix = KEY_PREFIX,
    private readonly now: () => number = Date.now
  ) {
    this.connection = new Redis(url, { maxRetriesPerRequest: 1, commandTimeout: COMMAND_TIMEOUT_MS, lazyConnect: true })
    this.connection.on('error', () => undefined)
  }

  record(name: string, answers: boolean): void {
    const at = this.now()
    const before = this.seen.get(name)
    const same = before?.answers === answers
    if (same && at - before.wrote < STATE_WRITE_EVERY_MS) return
    const state = { answers, since: same ? before.since : at, at }
    this.seen.set(name, { ...state, wrote: at })
    this.connection
      .multi()
      .hset(this.key(), name, JSON.stringify(state))
      .expire(this.key(), KEPT_SECONDS)
      .exec()
      .catch(() => undefined)
  }

  async all(): Promise<ReadonlyMap<string, FetcherState>> {
    const stored = Object.entries(await this.connection.hgetall(this.key())).map(
      ([name, text]) => [name, stateOf(text)] as const
    )
    return new Map(stored.filter((entry): entry is readonly [string, FetcherState] => entry[1] !== undefined))
  }

  close(): void {
    this.connection.disconnect()
  }

  private key(): string {
    return `${this.prefix}:fetcher-states`
  }
}

/** A state as it was written; nothing for a text that is no state, so that what another version wrote or a broken field is never shown. */
export function stateOf(text: string): FetcherState | undefined {
  try {
    const value = JSON.parse(text) as Partial<FetcherState>
    if (typeof value.answers !== 'boolean' || typeof value.since !== 'number' || typeof value.at !== 'number')
      return undefined
    return { answers: value.answers, since: value.since, at: value.at }
  } catch {
    return undefined
  }
}
