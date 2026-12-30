import { createHash, randomUUID } from 'node:crypto'
import { wait } from '../../http/index.js'
import type { Logger } from '@quaerentor/kernel'
import { drawPause, isUnlimited, type SourceLimit } from '../domain/outside-limit.js'
import {
  faultOfPage,
  faultOfRefusal,
  faultOfStatus,
  feedFaultOf,
  feedItemCount,
  type TryFault,
  PATIENCE_MS,
  TRY_VERDICT,
  waitAfter
} from '../domain/outside-tries.js'
import { OutsideTally } from './outside-tally.js'
import type { DataRequestSpec } from './data-requests.js'
import { DataRequestFailed, type DataRequestAnswer, DataRequestRefused } from './guarded-fetcher.js'
import type { OutsideLimits } from './outside-limits.js'
import { type OutsideTransport, type TransportChoice, TransportUnavailable } from './outside-transport.js'
import { mayLeaveTheMainServer } from '../domain/fetching-servers.js'
import { ReadGate } from './read-gate.js'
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
  /** The most tries this request may have, whatever its source allows: a request that a person waits for (a test of a data request) is tried once (28.3). */
  readonly maxTries?: number
  /** What a run's reading of this source has cost so far, shared by its requests: the waits after refusals count against its ten minutes (28.2). A request with none has a tally of its own. */
  readonly tally?: OutsideTally
}

/** What came of a request, for the counts of an admin's page (28.5). */
export interface OutsideEvent {
  readonly source: string
  /** The public address it went out by, or empty when it never went. */
  readonly address: string
  /** The name of the server that fetched it (28.10), none when it never went. */
  readonly server?: string
  readonly outcome: 'answered' | 'failed' | 'refused' | 'no-turn'
  /** The status of an answer that is not a success. */
  readonly status?: number
  /** How long it waited for its turn. */
  readonly waitedMs: number
  /** How many tries it took, when more than one (28.2). */
  readonly tries?: number
  /** How many of its tries a site refused, when any. */
  readonly refusals?: number
  /** Set when the answer was a feed with no items: a true answer, counted and never tried again. */
  readonly empty?: true
}

/** Hears what comes of each request. It must not throw. */
export interface OutsideObserver {
  observe(event: OutsideEvent): void
  /** A run left out a search of the source after all its tries (28.2). */
  leftOut?(source: string): void
}

/** An observer that hears nothing, for a process that counts nothing. */
export const UNOBSERVED: OutsideObserver = { observe: () => undefined, leftOut: () => undefined }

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
  /** Where a try again and a request given up are told; none says nothing. */
  readonly log?: Pick<Logger, 'info' | 'warn'>
  /** How many feeds' bodies this process reads at once; `FEEDS_READ_AT_ONCE` when not given (28.3). */
  readonly feedsAtOnce?: number
}

/**
 * How many feeds are read at the same time by one process, the rest waiting their turn in the order they came. A feed is held whole while it is read (up to 10 MB),
 * and the runner has 512 MB and handles 24 searches at once, each of which may read all of its bot's feeds: twelve is more than the nine feeds of one bot, so a
 * run alone waits for none, and the memory of the bodies stays within what the measure of 28.3 shows (its log).
 */
export const FEEDS_READ_AT_ONCE = 12

/** How long a request that was granted a turn holds its place among those on their way at once, if it never ends: a guarded request ends in 10 seconds. */
const HOLD_MS = 60_000
/** The longest that a request sleeps between two asks for its turn. */
const LONGEST_SLEEP_MS = 1000

/** How long a pause that was read as none is trusted before it is read again: a source with no limit asks the shared turns for a refusal's pause once a second at most. */
export const PAUSE_KEPT_MS = 1000
const MOST_PAUSES_KEPT = 5000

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
  /** What the shared turns said of the pause of a lane lately, so that a source with no limit does not ask them for each request. */
  private readonly pauses = new Map<string, { until: number; at: number }>()
  private readonly readings = new Map<string, Promise<number>>()
  private readonly now: () => number
  private readonly sleep: (ms: number) => Promise<void>
  private readonly chance: () => number
  private readonly newTicket: () => string
  private readonly feedGate: ReadGate

  constructor(private readonly parts: OutsideDoorParts) {
    this.feedGate = new ReadGate(parts.feedsAtOnce ?? FEEDS_READ_AT_ONCE)
    this.now = parts.now ?? Date.now
    this.sleep = parts.sleep ?? wait
    this.chance = parts.chance ?? Math.random
    this.newTicket = parts.ticket ?? randomUUID
  }

  /** What one run's reading of a source costs, for its requests to keep and its sources to read (28.2): the searches it leaves out are counted for the page of the admins. */
  tallyOf(source: string, parts: { readonly patienceMs?: number; readonly parent?: OutsideTally } = {}): OutsideTally {
    return new OutsideTally(
      source,
      parts.patienceMs ?? PATIENCE_MS,
      () => {
        this.parts.observer.leftOut?.(source)
      },
      parts.parent
    )
  }

  /** The requests of one source, as the guarded request's own `fetch`, so that a reader of feeds or a searcher takes them as it took that. */
  requestsOf(
    source: string,
    maxWaitMs: number,
    key?: string,
    tally?: OutsideTally
  ): { fetch(spec: DataRequestSpec): Promise<DataRequestAnswer> } {
    return {
      fetch: (spec) =>
        this.send({
          source,
          maxWaitMs,
          spec,
          ...(key !== undefined && { key }),
          ...(tally !== undefined && { tally })
        })
    }
  }

  /**
   * One request, with its tries by the one rule of record 0015: a refusal pauses the source at the address that was refused for every bot, a
   * lost connection waits a little, and a site that said no is not asked again. A try again goes to the server that sent the first, never to
   * another address; its turn is asked again each time, so a pause of the source holds it back with the rest.
   */
  async send(request: OutsideRequest): Promise<DataRequestAnswer> {
    const tally = request.tally ?? new OutsideTally(request.source)
    const startedAt = this.now()
    let address = ''
    let waitedMs = 0
    let tries = 0
    let refusals = 0
    let sentBy: OutsideTransport | undefined
    let failure: Error | undefined
    // The transport this request is bound to from its first turn until it ends, so that a server knows how many it has not finished (28.10)
    let bound: OutsideTransport | undefined
    let server: string | undefined
    try {
      for (;;) {
        const deadline = this.now() + request.maxWaitMs
        const turnAt = this.now()
        const turn = await this.turnOf(request, sentBy, deadline).catch((error: unknown) => {
          // A turn that does not come after a try that failed leaves that failure as the request's, which says more
          if (failure !== undefined && error instanceof OutsideNoTurn) throw failure
          throw error
        })
        const { transport, held, limit } = turn
        address = transport.address
        server = transport.server
        if (bound === undefined) {
          bound = transport
          bound.begin?.()
        }
        waitedMs += this.now() - turnAt
        let result: Tried
        try {
          result = await this.attempt(transport, request)
        } finally {
          if (held !== undefined) await this.parts.turns.release(held, address)
        }
        if ('unavailable' in result) {
          // A server that could not take the request, never having been sent it, is left out by the choice: the request asks again for a turn and meets
          // the others, in the time it was given. One that was sent once and is gone is a lost connection, tried again at the same server, and no other
          if (sentBy === undefined) {
            // It was never sent: not bound to the server that could not take it
            bound.end?.()
            bound = undefined
            // It never went: it is no server's, and went out by no address
            address = ''
            server = undefined
            if (this.now() >= deadline) throw result.unavailable
            continue
          }
          // The failure that stands is the one of the try that was sent: the server's being gone now is not the answer of the site
          result = { fault: { verdict: TRY_VERDICT.Lost }, error: failure ?? result.unavailable }
        }
        tries += 1
        sentBy = transport
        if ('answer' in result) {
          const empty = request.spec.feed === true && feedItemCount(result.answer.body) === 0
          this.tell({
            source: request.source,
            address,
            ...(server !== undefined && { server }),
            outcome: 'answered',
            waitedMs,
            ...(tries > 1 && { tries }),
            ...(refusals > 0 && { refusals }),
            ...(empty && { empty: true as const })
          })
          return result.answer
        }
        const { fault, error } = result
        failure = error
        if (fault.verdict === TRY_VERDICT.Refused) {
          refusals += 1
          tally.refusal()
        }
        if (fault.verdict === TRY_VERDICT.Never) throw error
        const wait = waitAfter(fault, tries, this.chance)
        // A site's refusal stops the source at that address for every bot, whether this request tries again or not
        if (fault.verdict === TRY_VERDICT.Refused) {
          await this.pauseSource(request, address, this.now() + wait)
        }
        // A user's POST may do something twice: it is never tried again, whatever the tries of its source. The service's own POST is a search, which reads only
        if (request.spec.method === 'POST' && request.spec.own !== true) throw error
        if (tries >= Math.min(limit.tries, request.maxTries ?? limit.tries)) {
          this.log(
            'warn',
            { source: request.source, address, tries, status: fault.status },
            'an outside request was given up after its tries'
          )
          throw error
        }
        if (!tally.mayWait(wait)) {
          this.log(
            'warn',
            { source: request.source, address, tries, status: fault.status },
            'an outside request was given up: the run has waited for the source as long as it may'
          )
          throw error
        }
        tally.waits(wait)
        this.log(
          'info',
          {
            source: request.source,
            address,
            tries,
            status: fault.status,
            waitMs: wait,
            refused: fault.verdict === TRY_VERDICT.Refused
          },
          'an outside request is tried again'
        )
        // A refusal's wait is the source's pause, which the next turn keeps; a lost connection waits by itself
        if (fault.verdict !== TRY_VERDICT.Refused) await this.sleep(wait)
      }
    } catch (error) {
      this.tell({
        ...this.eventOf(request, address, address === '' ? this.now() - startedAt : waitedMs, error),
        ...(server !== undefined && address !== '' && { server }),
        ...(tries > 1 && { tries }),
        ...(refusals > 0 && { refusals })
      })
      throw error
    } finally {
      bound?.end?.()
    }
  }

  /** One try: the transport's answer, or what kind of failure it was. A success that is not what was asked for counts as a failure. */
  private async attempt(transport: OutsideTransport, request: OutsideRequest): Promise<Tried> {
    // A feed's body is held whole while it is read: only so many are read at once, and the rest wait their turn
    const leave = request.spec.feed === true ? await this.feedGate.enter() : undefined
    try {
      let answer: DataRequestAnswer
      try {
        answer = await transport.fetch(request.spec)
      } finally {
        leave?.()
      }
      if (request.spec.feed !== true) return { answer }
      const page = feedFaultOf(answer.contentType, answer.body)
      if (page === undefined) return { answer }
      const host = URL.parse(request.spec.url)?.hostname ?? request.source
      return {
        fault: faultOfPage(page, request.source),
        error: new DataRequestFailed(
          `${host} answered with ${page === 'page' ? 'a web page' : 'a text that is cut'} in place of a feed`,
          answer.status
        )
      }
    } catch (error) {
      if (error instanceof TransportUnavailable) return { unavailable: error }
      if (error instanceof DataRequestFailed) {
        const fault =
          error.status === undefined ? { verdict: TRY_VERDICT.Lost } : faultOfStatus(error.status, error.retryAfterMs)
        return { fault, error }
      }
      if (error instanceof DataRequestRefused) return { fault: faultOfRefusal(error.refusal), error }
      throw error
    }
  }

  /** The source is not asked at `address` before `untilMs`, by any process: the shared turns keep it, and this process remembers it. */
  private async pauseSource(request: OutsideRequest, address: string, untilMs: number): Promise<void> {
    const ticket = { source: request.source, key: keyIdOf(request.key) }
    this.rememberPause(ticket, address, untilMs, this.now())
    try {
      await this.parts.turns.pause(ticket, address, untilMs)
    } catch (error) {
      this.log('warn', { source: request.source, err: error }, 'the pause of an outside source could not be shared')
    }
  }

  private rememberPause(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, until: number, at: number): void {
    if (this.pauses.size >= MOST_PAUSES_KEPT) this.pauses.clear()
    const id = JSON.stringify([ticket.source, ticket.key, address])
    this.pauses.set(id, { until: Math.max(until, this.pauses.get(id)?.until ?? 0), at })
  }

  /** Until when a refusal pauses the source at `address`: what the shared turns said less than a second ago, or still holds, or what they say now. */
  private async pausedUntil(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string): Promise<number> {
    const now = this.now()
    const known = this.pauses.get(JSON.stringify([ticket.source, ticket.key, address]))
    if (known !== undefined && (known.until > now || now - known.at < PAUSE_KEPT_MS)) {
      return known.until > now ? known.until : 0
    }
    // Requests that come together read it once
    const id = JSON.stringify([ticket.source, ticket.key, address])
    const reading =
      this.readings.get(id) ??
      this.parts.turns
        .pausedUntil(ticket, address, now)
        .catch((error: unknown) => {
          this.log('warn', { source: ticket.source, err: error }, 'the pause of an outside source could not be read')
          return 0
        })
        .finally(() => this.readings.delete(id))
    this.readings.set(id, reading)
    const until = await reading
    this.rememberPause(ticket, address, until, now)
    return until
  }

  /** The transport that may fetch the request now, and the turn it holds when a limit or a pause gave one. A try again keeps to `sentBy`, the server that sent the first. */
  private async turnOf(
    request: OutsideRequest,
    sentBy: OutsideTransport | undefined,
    deadline: number
  ): Promise<{ transport: OutsideTransport; held?: TurnTicket; limit: SourceLimit }> {
    const { source } = request
    const scope = {
      mainOnly: !mayLeaveTheMainServer({ ...request.spec, ...(request.key !== undefined && { key: request.key }) })
    }
    const ticket: TurnTicket = { source, key: keyIdOf(request.key), ticket: this.newTicket() }
    let entered = false
    try {
      for (;;) {
        const limit = await this.parts.limits.limitOf(source)
        let candidates: readonly OutsideTransport[]
        if (sentBy === undefined) {
          await this.parts.choice.refresh?.()
          candidates = this.parts.choice.candidatesOf(source, scope)
          if (candidates[0] === undefined) {
            // A server that the rules give the source but that is out for a moment is waited for, as a request waits for its turn: it has none only when no server may read it
            const left = deadline - this.now()
            if (!(this.parts.choice.outForNow?.(source, scope) ?? false) || left <= 0) {
              throw new OutsideNoTurn(source, 'no server may fetch it')
            }
            await this.sleep(Math.min(left, LONGEST_SLEEP_MS))
            continue
          }
        } else {
          // A try again goes to the server that sent the first, whatever the rules say now
          candidates = [sentBy]
        }
        if (isUnlimited(limit)) {
          // A refusal's pause holds back a source with no limit too, at the addresses it was refused at
          const free = await this.firstNotPaused(ticket, candidates)
          if (free !== undefined) {
            if (entered) {
              entered = false
              await this.parts.turns.leave(ticket)
            }
            return { transport: free, limit }
          }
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
          return { transport, held: ticket, limit }
        }
        const left = deadline - this.now()
        if (left <= 0) throw new OutsideNoTurn(source, 'its turn did not come in time')
        await this.sleep(Math.min(answer.retryInMs, left, LONGEST_SLEEP_MS))
      }
    } finally {
      if (entered) await this.parts.turns.leave(ticket)
    }
  }

  private async firstNotPaused(
    ticket: Pick<TurnTicket, 'source' | 'key'>,
    candidates: readonly OutsideTransport[]
  ): Promise<OutsideTransport | undefined> {
    const now = this.now()
    for (const candidate of candidates) {
      if ((await this.pausedUntil(ticket, candidate.address)) <= now) return candidate
    }
    return undefined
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

  private log(level: 'info' | 'warn', fields: Record<string, unknown>, message: string): void {
    this.parts.log?.[level](fields, message)
  }
}

/** What one try came to: an answer, the failure with how the rule reads it, or a transport that could not take the request at all. */
type Tried =
  | { readonly answer: DataRequestAnswer }
  | { readonly fault: TryFault; readonly error: Error }
  | { readonly unavailable: TransportUnavailable }
