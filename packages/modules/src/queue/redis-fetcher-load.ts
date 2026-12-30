import { randomUUID } from 'node:crypto'
import { Redis } from 'ioredis'
import type { FetcherLoad } from '@quaerentor/kernel'
import { KEY_PREFIX } from './key-prefix.js'

/** A write that fails is lost, and a connection that fails is told by the next write: neither is worth a word. */
const ignore = (): void => undefined

/** A number that was not written again for this long is no one's any more: the process that wrote it is gone. */
const FRESH_MS = 90_000
/** A process writes again, while a server has requests of it open, this often. */
const KEEP_FRESH_MS = 30_000

/**
 * How many requests each fetching server has not finished, on the queue's Redis (28.10): one hash, a field for each process and server, so that the API can sum what
 * every runner holds open. A process that stops writing leaves by itself after a minute and a half. Recording never waits and never fails a request.
 */
export class RedisFetcherLoad implements FetcherLoad {
  private readonly connection: Redis
  private readonly process = randomUUID()
  private readonly open = new Map<string, number>()
  private readonly timer: NodeJS.Timeout

  constructor(
    url: string,
    private readonly prefix = KEY_PREFIX,
    private readonly now: () => number = Date.now
  ) {
    this.connection = new Redis(url, { maxRetriesPerRequest: 1, commandTimeout: 2000, lazyConnect: true })
    this.connection.on('error', ignore)
    this.timer = setInterval(() => {
      this.keepFresh()
    }, KEEP_FRESH_MS)
    this.timer.unref()
  }

  record(name: string, open: number): void {
    if (open > 0) this.open.set(name, open)
    else this.open.delete(name)
    this.write(name, open)
  }

  async all(): Promise<ReadonlyMap<string, number>> {
    const now = this.now()
    const total = new Map<string, number>()
    for (const [field, text] of Object.entries(await this.connection.hgetall(this.key()))) {
      const [open, at] = text.split('|').map(Number)
      const name = field.slice(0, field.lastIndexOf('|'))
      if (open === undefined || at === undefined || !(open > 0) || now - at > FRESH_MS) continue
      total.set(name, (total.get(name) ?? 0) + open)
    }
    return total
  }

  /** Writes again what this process holds open, so that it is not taken for gone. */
  keepFresh(): void {
    for (const [name, open] of this.open) this.write(name, open)
  }

  close(): void {
    clearInterval(this.timer)
    this.connection.disconnect()
  }

  private write(name: string, open: number): void {
    const field = `${name}|${this.process}`
    const done =
      open > 0
        ? this.connection.hset(this.key(), field, `${String(open)}|${String(this.now())}`)
        : this.connection.hdel(this.key(), field)
    done.catch(ignore)
  }

  private key(): string {
    return `${this.prefix}:fetcher-load`
  }
}
