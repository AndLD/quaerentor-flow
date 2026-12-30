import { createHash, randomUUID } from 'node:crypto'
import { wait } from '../../http/index.js'
import { drawPause, isUnlimited } from '../domain/outside-limit.js'
import type { DataRequestSpec } from './data-requests.js'
import { DataRequestFailed, type DataRequestAnswer, DataRequestRefused } from './guarded-fetcher.js'
import type { OutsideLimits } from './outside-limits.js'
import { type OutsideTransport, type TransportChoice, TransportUnavailable } from './outside-transport.js'
import { mayLeaveTheMainServer } from '../domain/fetching-servers.js'
import type { TurnTicket, Turns } from '@quaerentor/kernel'

/** The token of the door among the providers. */
export const OUTSIDE_DOOR = Symbol('OutsideDoor')

/** The request had no turn in the time it was given, or no transport may fetch its source: there is no answer, and the request was never sent. */
export class OutsideNoTurn extends Error {
  constructor(
    readonly source: string,
    readonly reason: string
  ) {
    super(`no turn at ${source}: ${reason}`)
    this.name = 'OutsideNoTurn'
  }
}

/** One request that reads from outside, with what the door needs of it. */
export interface OutsideRequest {
  /** The name of the source (`google-news`), or the host that is asked. */
  readonly source: string
  /** An id of the key that the source is asked with, for the sources that have one (Tavily): its requests are counted for each key. Never the key itself. */
  readonly key?: string
  /** How long the request may wait for its turn, in milliseconds. */
  readonly maxWaitMs: number
  readonly spec: DataRequestSpec
}

/** What came of a request, for the counts of an admin's page (28.5). */
export interface OutsideEvent {
  readonly source: string
  /** The public address it went out by, or empty when it never went. */
  readonly address: string
  readonly outcome: 'answered' | 'failed' | 'refused' | 'no-turn'
  /** The status of an answer that is not a success. */
  readonly status?: number
  /** How long it waited for its turn. */
  readonly waitedMs: number
}

/** Hears what comes of each request. It must not throw. */
export interface OutsideObserver {
  observe(event: OutsideEvent): void
}

/** An observer that hears nothing, for a process that counts nothing. */
export const UNOBSERVED: OutsideObserver = { observe: () => undefined }

export interface OutsideDoorParts {
  readonly limits: OutsideLimits
  readonly turns: Turns
  readonly choice: TransportChoice
  readonly observer: OutsideObserver
  /** The clock, the wait and the chance are the test's own where it needs them. */
  readonly now?: () => number
  readonly sleep?: (ms: number) => Promise<void>
  readonly chance?: () => number
  readonly ticket?: () => string
}

/** How long a request that was granted a turn holds its place among those on their way at once, if it never ends: a guarded request ends in 10 seconds. */
const HOLD_MS = 60_000
/** The longest that a request sleeps between two asks for its turn. */
const LONGEST_SLEEP_MS = 1000

/** The id of a key in the names of the turns: a hash, so that the key itself is never in Redis. */
const keyIdOf = (key: string | undefined): string =>
  key === undefined ? '' : createHash('sha256').update(key).digest('hex').slice(0, 16)

/**
 * The one door of every request that reads from outside (record 0015): the caller gives the request, its source and how long it may wait, and
 * gets the answer, or the reason that there is none. A source with no limit goes at once and costs no call of the shared turns. A source with one
 * waits in the line of its source, in the order asked, until the limit lets it go at the address of a transport that may fetch it; the
 * transport is chosen when the turn comes, by the rules of that moment, and the limit is read again at each ask, so a change works from the next.
 */
export class OutsideDoor {
  private readonly now: () => number
  private readonly sleep: (ms: number) => Promise<void>
  private readonly chance: () => number
  private readonly newTicket: () => string

  constructor(private readonly parts: OutsideDoorParts) {
    this.now = parts.now ?? Date.now
    this.sleep = parts.sleep ?? wait
    this.chance = parts.chance ?? Math.random
    this.newTicket = parts.ticket ?? randomUUID
  }

  /** The requests of one source, as the guarded request's own `fetch`, so that a reader of feeds or a searcher takes them as it took that. */
  requestsOf(
    source: string,
    maxWaitMs: number,
    key?: string
  ): { fetch(spec: DataRequestSpec): Promise<DataRequestAnswer> } {
    return { fetch: (spec) => this.send({ source, maxWaitMs, spec, ...(key !== undefined && { key }) }) }
  }

  async send(request: OutsideRequest): Promise<DataRequestAnswer> {
    const startedAt = this.now()
    const deadline = startedAt + request.maxWaitMs
    let address = ''
    let waitedMs = 0
    try {
      for (;;) {
        const { transport, held } = await this.turnOf(request, deadline)
        address = transport.address
        waitedMs = this.now() - startedAt
        try {
          const answer = await transport.fetch(request.spec)
          this.tell({ source: request.source, address, outcome: 'answered', waitedMs })
          return answer
        } catch (error) {
          // A server that could not take the request, never having been sent it, is left out by the choice: the request asks again for a turn
          // and meets the others, in the time it was given. One that was sent once failed, and is not sent again from here
          if (!(error instanceof TransportUnavailable) || this.now() >= deadline) throw error
        } finally {
          if (held !== undefined) await this.parts.turns.release(held, address)
        }
      }
    } catch (error) {
      this.tell(this.eventOf(request, address, address === '' ? this.now() - startedAt : waitedMs, error))
      throw error
    }
  }

  /** The transport that may fetch the request now, and the turn it holds when a limit gave one. */
  private async turnOf(
    request: OutsideRequest,
    deadline: number
  ): Promise<{ transport: OutsideTransport; held?: TurnTicket }> {
    const { source } = request
    const scope = {
      mainOnly: !mayLeaveTheMainServer({ ...request.spec, ...(request.key !== undefined && { key: request.key }) })
    }
    const ticket: TurnTicket = { source, key: keyIdOf(request.key), ticket: this.newTicket() }
    let entered = false
    try {
      for (;;) {
        const limit = await this.parts.limits.limitOf(source)
        await this.parts.choice.refresh?.()
        const candidates = this.parts.choice.candidatesOf(source, scope)
        const [first] = candidates
        if (first === undefined) {
          // A server that the rules give the source but that is out for a moment is waited for, as a request waits for its turn: it has none only when no server may read it
          const left = deadline - this.now()
          if (!(this.parts.choice.outForNow?.(source, scope) ?? false) || left <= 0) {
            throw new OutsideNoTurn(source, 'no server may fetch it')
          }
          await this.sleep(Math.min(left, LONGEST_SLEEP_MS))
          continue
        }
        if (isUnlimited(limit)) {
          if (entered) {
            entered = false
            await this.parts.turns.leave(ticket)
          }
          return { transport: first }
        }
        entered = true
        const now = this.now()
        const answer = await this.parts.turns.take({
          ...ticket,
          // Two servers of one public address share its limit: the address is asked once
          addresses: [...new Set(candidates.map(({ address }) => address))],
          limit,
          pauseMs: drawPause(limit.pause, this.chance),
          pauseCapMs: limit.pause?.toMs ?? 0,
          now,
          holdMs: HOLD_MS
        })
        if (answer.granted) {
          entered = false
          const transport = candidates.find(({ address }) => address === answer.address)
          if (transport === undefined) {
            await this.parts.turns.release(ticket, answer.address)
            throw new OutsideNoTurn(source, `the turns granted an address that is not a candidate: ${answer.address}`)
          }
          return { transport, held: ticket }
        }
        const left = deadline - this.now()
        if (left <= 0) throw new OutsideNoTurn(source, 'its turn did not come in time')
        await this.sleep(Math.min(answer.retryInMs, left, LONGEST_SLEEP_MS))
      }
    } finally {
      if (entered) await this.parts.turns.leave(ticket)
    }
  }

  private eventOf(request: OutsideRequest, address: string, waitedMs: number, error: unknown): OutsideEvent {
    const event = { source: request.source, address, waitedMs }
    if (error instanceof OutsideNoTurn) return { ...event, outcome: 'no-turn' }
    if (error instanceof DataRequestRefused) return { ...event, outcome: 'refused' }
    if (error instanceof DataRequestFailed) {
      return { ...event, outcome: 'failed', ...(error.status !== undefined && { status: error.status }) }
    }
    return { ...event, outcome: 'failed' }
  }

  private tell(event: OutsideEvent): void {
    this.parts.observer.observe(event)
  }
}
