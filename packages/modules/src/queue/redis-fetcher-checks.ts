import { randomUUID } from 'node:crypto'
import { Redis } from 'ioredis'
import {
  FETCHER_CHECK_OUTCOME,
  type FetcherCheckAsk,
  type FetcherCheckResult,
  type FetcherChecks
} from '@quaerentor/kernel'
import { wait } from '../http/index.js'
import { KEY_PREFIX } from './key-prefix.js'

/** How often the API looks for the answer of a runner. */
const POLL_MS = 150
/** An ask that waits longer than this is no one's any more: the page that made it has given up. */
const ASK_STALE_MS = 30_000
/** How long a runner waits for an ask before it looks at whether it was asked to stop. */
const BLOCK_SECONDS = 2
/** An answer is kept this long, and read once. */
const ANSWER_KEPT_SECONDS = 60

/**
 * The checks of the fetching servers on the queue's Redis (28.10): the API puts an ask in a list and waits for its answer, and a runner, which holds the key
 * pair that opens the secret of a server, takes asks from the list one at a time, checks the server and writes the answer. What passes through Redis is the name of
 * a server and what came of the check: never a secret.
 */
export class RedisFetcherChecks implements FetcherChecks {
  private readonly connection: Redis

  constructor(
    private readonly url: string,
    private readonly prefix = KEY_PREFIX,
    private readonly now: () => number = Date.now
  ) {
    this.connection = new Redis(url, { maxRetriesPerRequest: 1, commandTimeout: 2000, lazyConnect: true })
    this.connection.on('error', () => undefined)
  }

  async ask(ask: FetcherCheckAsk, waitMs: number): Promise<FetcherCheckResult> {
    const id = randomUUID()
    const body = JSON.stringify({ id, at: this.now(), ...ask })
    const gone: FetcherCheckResult = { outcome: FETCHER_CHECK_OUTCOME.NoRunner }
    try {
      await this.connection.lpush(this.list(), body)
      const until = this.now() + waitMs
      while (this.now() < until) {
        const answer = await this.connection.getdel(this.answerKey(id))
        if (answer !== null) return resultOf(answer) ?? gone
        await wait(POLL_MS)
      }
      await this.connection.lrem(this.list(), 0, body)
    } catch {
      return gone
    }
    return gone
  }

  serve(handler: (ask: FetcherCheckAsk) => Promise<FetcherCheckResult>): { stop(): Promise<void> } {
    // A blocking read holds its connection, so a runner that serves has one of its own
    const own = new Redis(this.url, { maxRetriesPerRequest: null, lazyConnect: true })
    own.on('error', () => undefined)
    const state = { stopped: false }
    const stopping = (): boolean => state.stopped
    const loop = (async (): Promise<void> => {
      while (!stopping()) {
        try {
          const taken = await own.brpop(this.list(), BLOCK_SECONDS)
          if (taken === null) continue
          const parsed = askOf(taken[1])
          if (parsed === undefined || this.now() - parsed.at > ASK_STALE_MS) continue
          const result = await handler(parsed.ask)
          await this.connection.set(this.answerKey(parsed.id), JSON.stringify(result), 'EX', ANSWER_KEPT_SECONDS)
        } catch {
          // Redis is away for a moment: look again after a little
          if (!stopping()) await wait(1000)
        }
      }
    })()
    return {
      stop: async () => {
        state.stopped = true
        own.disconnect()
        await loop
        this.connection.disconnect()
      }
    }
  }

  private list(): string {
    return `${this.prefix}:fetcher-checks`
  }

  private answerKey(id: string): string {
    return `${this.prefix}:fetcher-check:${id}`
  }
}

const OUTCOMES: readonly string[] = Object.values(FETCHER_CHECK_OUTCOME)

/** The ask in a text of the list, or nothing when it is none: what another version or a stray write left is never taken up. */
export function askOf(text: string): { id: string; at: number; ask: FetcherCheckAsk } | undefined {
  try {
    const value = JSON.parse(text) as { id?: unknown; at?: unknown; name?: unknown; trustNewCertificate?: unknown }
    if (typeof value.id !== 'string' || typeof value.at !== 'number' || typeof value.name !== 'string') return undefined
    return {
      id: value.id,
      at: value.at,
      ask: { name: value.name, trustNewCertificate: value.trustNewCertificate === true }
    }
  } catch {
    return undefined
  }
}

/** The result in a text that a runner wrote, or nothing when it is none. */
export function resultOf(text: string): FetcherCheckResult | undefined {
  try {
    const value = JSON.parse(text) as { outcome?: unknown; detail?: unknown; pinned?: unknown }
    if (typeof value.outcome !== 'string' || !OUTCOMES.includes(value.outcome)) return undefined
    return {
      outcome: value.outcome as FetcherCheckResult['outcome'],
      ...(typeof value.detail === 'string' && { detail: value.detail }),
      ...(typeof value.pinned === 'boolean' && { pinned: value.pinned })
    }
  } catch {
    return undefined
  }
}
