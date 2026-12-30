import type { FetcherLoad, FetcherStates, Logger } from '@quaerentor/kernel'
import {
  type FetchingServer,
  type FetchingSnapshot,
  MAIN_ALONE,
  MAIN_SERVER,
  mainReads,
  mayRead
} from '../domain/fetching-servers.js'
import type { DataRequestSpec } from './data-requests.js'
import type { DataRequestAnswer } from './guarded-fetcher.js'
import {
  type ChoiceScope,
  type OutsideTransport,
  type TransportChoice,
  TransportUnavailable
} from './outside-transport.js'

/** The list of the fetching servers and what each reads, in the store, taken whole at one version (28.4). */
export interface FetchingStore {
  read(): Promise<FetchingSnapshot>
}

/** How long a process goes on with the list it has read before it reads it again: an admin's change is seen in this time, with no restart. */
export const FETCHING_KEPT_MS = 5000

/** How long a server that did not answer is left out, until a request tries it again. */
export const DOWN_MS = 10_000

/** How long a server that said it is full is left out. */
export const BUSY_MS = 1000

/** A transport with what the choice keeps of it: the requests on their way, and the time until which it is left out. */
class Tracked implements OutsideTransport {
  inFlight = 0
  downUntil = Number.NEGATIVE_INFINITY

  constructor(
    readonly key: string,
    readonly server: string,
    private readonly inner: OutsideTransport,
    private readonly now: () => number,
    /** Told after each request whether the server answered it: the page of the admins shows it (28.5). */
    private readonly saw: (answers: boolean) => void = () => undefined,
    /** Told when a request is bound to the server and when it is finished, for the page (28.10). */
    private readonly counted: (change: 1 | -1) => void = () => undefined
  ) {}

  begin(): void {
    this.counted(1)
  }

  end(): void {
    this.counted(-1)
  }

  get address(): string {
    return this.inner.address
  }

  async fetch(spec: DataRequestSpec): Promise<DataRequestAnswer> {
    this.inFlight += 1
    try {
      const answer = await this.inner.fetch(spec)
      this.saw(true)
      return answer
    } catch (error) {
      if (error instanceof TransportUnavailable) this.downUntil = this.now() + (error.busy ? BUSY_MS : DOWN_MS)
      // A request that the site refused or that failed was answered by the server: only one that was never sent says it does not answer
      this.saw(!(error instanceof TransportUnavailable) || error.busy)
      throw error
    } finally {
      this.inFlight -= 1
    }
  }
}

/** What a snapshot comes to once its servers have transports. */
interface Plan {
  readonly snapshot: FetchingSnapshot
  readonly servers: readonly { readonly server: FetchingServer; readonly transport: Tracked }[]
}

export interface FetchingChoiceParts {
  readonly store: FetchingStore
  /** The transport that fetches in this process. */
  readonly main: OutsideTransport
  /** The transport of a server of the list, or nothing where this process cannot use it (its secret does not open here). */
  readonly transportOf: (server: FetchingServer) => OutsideTransport | undefined
  readonly log: Logger
  readonly now?: () => number
  /** Where what a request saw of a server is kept for the admins' page (28.5); none keeps nothing. */
  readonly states?: FetcherStates
  /** Where the requests that each server has not finished are kept for the admins' page (28.10); none keeps nothing. */
  readonly load?: FetcherLoad
  /** A process that holds no key of the secrets (the API) reads built in whatever the list says. */
  readonly builtInOnly?: boolean
}

/**
 * Which servers may fetch a source (record 0015, 28.4), by the list and the rules as they stand now, asked at each turn: a request that waits belongs
 * to its source and to no server, and meets the new rules the next time it asks. The list is read whole, once in a while and never for each request;
 * a list that cannot be read leaves the last one, or the main server alone. A server of the list that is paused, that has no rule, or that did not answer
 * a moment ago is left out; those with the fewest requests on their way come first, and the others take turns.
 */
export class FetchingChoice implements TransportChoice {
  private readonly now: () => number
  private readonly main: Tracked
  private plan: Plan | undefined
  private readonly kept = new Map<string, Tracked>()
  private readAt = Number.NEGATIVE_INFINITY
  private reading: Promise<void> | undefined
  private generation = 0
  private asks = 0
  private readonly unfinished = new Map<string, number>()

  constructor(private readonly parts: FetchingChoiceParts) {
    this.now = parts.now ?? Date.now
    this.main = new Tracked(MAIN_SERVER, MAIN_SERVER, parts.main, this.now)
  }

  async refresh(): Promise<void> {
    if (this.parts.builtInOnly === true) return
    if (this.now() - this.readAt >= FETCHING_KEPT_MS) {
      const reading = this.read()
      // The first read, and the first after `forget`, are waited for; any other runs behind the request
      if (this.plan === undefined || this.readAt === Number.NEGATIVE_INFINITY) await reading
    }
  }

  /** Forgets what was read, so that the next request reads the list: the page of the admins (28.10) calls it after a save in its own process. */
  forget(): void {
    this.generation += 1
    this.readAt = Number.NEGATIVE_INFINITY
  }

  candidatesOf(source: string, scope?: ChoiceScope): readonly OutsideTransport[] {
    if (scope?.mainOnly === true || this.parts.builtInOnly === true) return [this.main]
    const { snapshot, servers } = this.plan ?? this.alone()
    const now = this.now()
    const candidates: Tracked[] = []
    if (mainReads(snapshot, source)) candidates.push(this.main)
    for (const { server, transport } of servers) {
      if (mayRead(snapshot, server, source) && transport.downUntil <= now) candidates.push(transport)
    }
    // Those with the fewest requests on their way first; of those with as many, each ask begins with the next one, so that requests that come at the
    // same moment, when none is on its way yet, are shared and not all given to the first
    const start = this.asks++
    const place = (candidate: Tracked): number =>
      (candidates.indexOf(candidate) - (start % candidates.length) + candidates.length) % candidates.length
    return [...candidates].sort((one, other) => one.inFlight - other.inFlight || place(one) - place(other))
  }

  /** Whether a server that the rules let read the source is out for a moment, so that a request waits for it and does not fail. */
  outForNow(source: string, scope?: ChoiceScope): boolean {
    if (scope?.mainOnly === true || this.parts.builtInOnly === true) return false
    const { snapshot, servers } = this.plan ?? this.alone()
    const now = this.now()
    return servers.some(({ server, transport }) => mayRead(snapshot, server, source) && transport.downUntil > now)
  }

  private alone(): Plan {
    return { snapshot: MAIN_ALONE, servers: [] }
  }

  /** One read at a time, whoever asks. */
  private read(): Promise<void> {
    const generation = this.generation
    this.reading ??= this.parts.store.read().then(
      (snapshot) => {
        this.plan = this.planOf(snapshot)
        this.finish(generation)
      },
      (error: unknown) => {
        this.finish(generation)
        this.parts.log.warn({ err: error }, 'The fetching servers could not be read: the last list stands')
      }
    )
    return this.reading
  }

  private finish(generation: number): void {
    this.reading = undefined
    // A `forget` while the read was on its way leaves the read as not done
    if (generation === this.generation) this.readAt = this.now()
  }

  /** The servers of a snapshot with their transports, each kept while its entry stays as it was, so that what is known of its health and its load stays. */
  private planOf(snapshot: FetchingSnapshot): Plan {
    const now = new Map<string, Tracked>()
    const servers: { server: FetchingServer; transport: Tracked }[] = []
    for (const server of snapshot.servers) {
      const key = [
        server.name,
        server.address,
        server.publicAddress,
        server.sealedSecret,
        server.certificateFingerprint ?? ''
      ].join('\n')
      let transport = this.kept.get(key)
      if (transport === undefined) {
        const inner = this.opened(server)
        if (inner === undefined) continue
        transport = new Tracked(
          key,
          server.name,
          inner,
          this.now,
          (answers) => {
            this.parts.states?.record(server.name, answers)
          },
          (change) => {
            this.bound(server.name, change)
          }
        )
      }
      now.set(key, transport)
      servers.push({ server, transport })
    }
    this.kept.clear()
    for (const [key, transport] of now) this.kept.set(key, transport)
    return { snapshot, servers }
  }

  /**
   * The requests bound to a server and not finished, their further tries included, counted for the name and not for a transport, so that a server whose secret was changed
   * while requests were under way still counts them: what a paused server has left to finish (28.10).
   */
  private bound(name: string, change: 1 | -1): void {
    const open = Math.max(0, (this.unfinished.get(name) ?? 0) + change)
    if (open === 0) this.unfinished.delete(name)
    else this.unfinished.set(name, open)
    this.parts.load?.record(name, open)
  }

  private opened(server: FetchingServer): OutsideTransport | undefined {
    try {
      return this.parts.transportOf(server)
    } catch (error) {
      this.parts.log.warn(
        { err: error, server: server.name },
        'A fetching server was left out: its secret does not open here'
      )
      return undefined
    }
  }
}
