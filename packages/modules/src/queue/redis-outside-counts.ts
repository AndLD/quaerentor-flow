import { Redis } from 'ioredis'
import {
  COUNT_HOUR_MS,
  COUNTS_KEPT_DAYS,
  hourOf,
  NO_COUNTS,
  type OutsideCounter,
  type OutsideCounts,
  type OutsideCountsOf
} from '@quaerentor/kernel'
import { KEY_PREFIX } from './key-prefix.js'

const COMMAND_TIMEOUT_MS = 2000
const KEPT_SECONDS = COUNTS_KEPT_DAYS * 24 * 3600

/**
 * The counts of the door on the queue's Redis (28.2): a hash for each source and hour, `HINCRBY` for each count, kept eight days; the sources
 * counted in an hour are in a set beside, so that the page of the admins (28.5) reads them all without a scan. A count that cannot be sent is
 * lost and never fails a request.
 */
export class RedisOutsideCounts implements OutsideCounts {
  private readonly connection: Redis

  constructor(
    url: string,
    private readonly prefix = KEY_PREFIX,
    private readonly now: () => number = Date.now
  ) {
    this.connection = new Redis(url, { maxRetriesPerRequest: 1, commandTimeout: COMMAND_TIMEOUT_MS, lazyConnect: true })
    this.connection.on('error', () => undefined)
  }

  add(source: string, counter: OutsideCounter, by = 1): void {
    const hour = hourOf(this.now())
    this.connection
      .multi()
      .hincrby(this.hashKey(source, hour), counter, by)
      .expire(this.hashKey(source, hour), KEPT_SECONDS)
      .sadd(this.setKey(hour), source)
      .expire(this.setKey(hour), KEPT_SECONDS)
      .exec()
      .catch(() => undefined)
  }

  async since(sinceMs: number): Promise<ReadonlyMap<string, OutsideCountsOf>> {
    const sources = new Map<string, Record<OutsideCounter, number>>()
    const last = hourOf(this.now())
    for (let hour = hourOf(sinceMs); hour <= last; hour += COUNT_HOUR_MS) {
      for (const source of await this.connection.smembers(this.setKey(hour))) {
        const stored = await this.connection.hgetall(this.hashKey(source, hour))
        const of = sources.get(source) ?? { ...NO_COUNTS }
        for (const counter of Object.keys(NO_COUNTS) as OutsideCounter[]) of[counter] += Number(stored[counter] ?? 0)
        sources.set(source, of)
      }
    }
    return sources
  }

  close(): void {
    this.connection.disconnect()
  }

  private hashKey(source: string, hour: number): string {
    return `${this.prefix}:outside-counts:${String(hour)}:${encodeURIComponent(source)}`
  }

  private setKey(hour: number): string {
    return `${this.prefix}:outside-counts:${String(hour)}`
  }
}
