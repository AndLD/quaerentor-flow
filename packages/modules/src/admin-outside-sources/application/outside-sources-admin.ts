import {
  ADMIN_OUTSIDE_HOSTS,
  blockedDomainOf,
  type FetchingRule,
  NO_COUNTS_SHOWN,
  OUTSIDE_LIMITS_REACH_MS,
  outsideLimitProblem,
  type OutsideFetcher,
  type OutsideLimit,
  type OutsideLimitProblem,
  type OutsideSource,
  type OutsideSources,
  type ShownOutsideCounts
} from '@quaerentor/contracts'
import type {
  Clock,
  FetcherState,
  FetcherStates,
  OutsideCountsOf,
  SourceTurns,
  TurnsOverview
} from '@quaerentor/kernel'
import {
  DEFAULT_LIMITS,
  type FetchingServer,
  type FetchingSnapshot,
  type FetchingStore,
  isUnlimited,
  type LimitSettings,
  mainReads,
  MAIN_SERVER,
  mayRead,
  NAMED_SOURCES,
  NO_LIMIT,
  type OutsideCounts,
  type SourceLimit,
  serverCounted
} from '../../search/index.js'

/** The token of `OutsideSourcesAdmin` among the providers. */
export const OUTSIDE_SOURCES_ADMIN = Symbol('OutsideSourcesAdmin')

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** What the page may ask of a source that it refuses: a limit with a pause that the rule does not allow. */
export class OutsideLimitRefused extends Error {
  constructor(readonly problem: OutsideLimitProblem) {
    super(`The limit was refused: ${problem}`)
  }
}

/** What the page reads of the world at one moment: the settings, the servers, the counts, the turns and the states. */
interface Look {
  readonly now: number
  readonly stored: ReadonlyMap<string, SourceLimit>
  readonly snapshot: FetchingSnapshot
  readonly day: ReadonlyMap<string, OutsideCountsOf>
  readonly week: ReadonlyMap<string, OutsideCountsOf>
  readonly turns: ReadonlyMap<string, SourceTurns>
  readonly states: ReadonlyMap<string, FetcherState>
}

const iso = (ms: number): string => new Date(ms).toISOString()

const shownCounts = (counts: OutsideCountsOf | undefined): ShownOutsideCounts => ({ ...NO_COUNTS_SHOWN, ...counts })

/** A source that the page may list or change: a name, or a bare host, and never an address with a path or a query. */
export const isShownSource = (id: string): boolean => blockedDomainOf(id) === id

/**
 * The outside sources in the admin area (task 28.5): the limit of each, its tries, its queue, its pause, its counts and the servers that fetch it, and the
 * changes that an admin makes, which every process reads within a few seconds, with no restart (the door reads the table of limits again at that rate).
 * What it lists comes from what the door counts, the settings and the one list of the sources that have a name: no source is written here by hand,
 * so the sources that the other tasks of the phase send through the door appear by themselves.
 */
export class OutsideSourcesAdmin {
  constructor(
    private readonly limits: LimitSettings,
    private readonly servers: FetchingStore,
    private readonly counts: OutsideCounts,
    private readonly turns: TurnsOverview,
    private readonly states: FetcherStates,
    private readonly clock: Clock
  ) {}

  async list(): Promise<OutsideSources> {
    const look = await this.look()
    const named = NAMED_SOURCES.map((id) => this.rowOf(id, true, look))
    const seen = new Set<string>([...look.week.keys(), ...look.day.keys(), ...look.stored.keys(), ...look.turns.keys()])
    const hosts = [...seen]
      .filter((id) => !NAMED_SOURCES.includes(id) && isShownSource(id))
      .map((id) => this.rowOf(id, false, look))
      .sort(
        (one, other) =>
          trouble(other) - trouble(one) || other.week.requests - one.week.requests || (one.id < other.id ? -1 : 1)
      )
    return {
      sources: named,
      hosts: hosts.slice(0, ADMIN_OUTSIDE_HOSTS),
      hostsTotal: hosts.length,
      fetchers: this.fetchersOf(look),
      reachMs: OUTSIDE_LIMITS_REACH_MS,
      now: iso(look.now)
    }
  }

  /** A source as it stands now. */
  async source(id: string, lenient = false): Promise<OutsideSource> {
    return this.rowOf(id, NAMED_SOURCES.includes(id), await this.look(lenient))
  }

  /** Sets the limit and the tries of a source; the limit that holds nothing back is the way to switch it off. */
  async set(id: string, limit: OutsideLimit): Promise<OutsideSource> {
    const problem = outsideLimitProblem(limit)
    if (problem !== null) throw new OutsideLimitRefused(problem)
    await this.limits.set(id, limit, this.clock.now())
    return this.source(id, true)
  }

  /** Puts the code's default back; nothing when an admin had set none. */
  async reset(id: string): Promise<OutsideSource | null> {
    return (await this.limits.remove(id)) ? this.source(id, true) : null
  }

  /** Ends the pause that refusals set for a source; nothing when it was not paused. */
  async endPause(id: string): Promise<OutsideSource | null> {
    const turns = (await this.turns.overview(this.clock.now().getTime())).get(id)
    if (turns === undefined || turns.pauses.length === 0) return null
    await this.turns.endPauses(id)
    return this.source(id, true)
  }

  /** `lenient`: what the runners record on Redis is left out when Redis does not answer, so that the answer to a change that was made is never lost. */
  private async look(lenient = false): Promise<Look> {
    const now = this.clock.now().getTime()
    const soft = <T>(read: Promise<ReadonlyMap<string, T>>): Promise<ReadonlyMap<string, T>> =>
      lenient ? read.catch(() => new Map<string, T>()) : read
    const [stored, snapshot, day, week, turns, states] = await Promise.all([
      this.limits.all(),
      this.servers.read(),
      soft(this.counts.since(now - DAY_MS)),
      soft(this.counts.since(now - 7 * DAY_MS)),
      soft(this.turns.overview(now)),
      soft(this.states.all())
    ])
    return { now, stored, snapshot, day, week, turns, states }
  }

  private rowOf(id: string, named: boolean, look: Look): OutsideSource {
    const defaultLimit = DEFAULT_LIMITS[id] ?? NO_LIMIT
    const limit = look.stored.get(id) ?? defaultLimit
    const turns = look.turns.get(id)
    const pausedUntil = Math.max(0, ...(turns?.pauses.map(({ untilMs }) => untilMs) ?? []))
    return {
      id,
      named,
      limit,
      defaultLimit,
      changed: look.stored.has(id),
      unlimited: isUnlimited(limit),
      day: shownCounts(look.day.get(id)),
      week: shownCounts(look.week.get(id)),
      waiting: turns?.waiting.count ?? 0,
      longestWaitMs: turns?.waiting.longestMs ?? 0,
      pausedUntil: pausedUntil > look.now ? iso(pausedUntil) : null,
      fetchedBy: fetchedBy(id, look.snapshot)
    }
  }

  private fetchersOf(look: Look): OutsideFetcher[] {
    const { snapshot, states } = look
    const rule = (name: string): FetchingRule | null => {
      const stored = Object.hasOwn(snapshot.rules, name) ? snapshot.rules[name] : undefined
      return stored === undefined
        ? null
        : stored.kind === 'all'
          ? stored
          : { kind: stored.kind, sources: [...stored.sources] }
    }
    const day = (name: string): { requests: number; refused: number; failed: number } => {
      const counted = look.day.get(serverCounted(name))
      return { requests: counted?.requests ?? 0, refused: counted?.refused ?? 0, failed: counted?.failed ?? 0 }
    }
    return [
      {
        name: MAIN_SERVER,
        main: true,
        publicAddress: null,
        paused: false,
        answers: true,
        since: null,
        reads: rule(MAIN_SERVER) ?? { kind: 'all' },
        day: day(MAIN_SERVER)
      },
      ...snapshot.servers.map((server: FetchingServer): OutsideFetcher => {
        const state = states.get(server.name)
        return {
          name: server.name,
          main: false,
          publicAddress: server.publicAddress,
          paused: server.paused,
          answers: state?.answers ?? null,
          since: state === undefined ? null : iso(state.since),
          reads: rule(server.name),
          day: day(server.name)
        }
      })
    ]
  }
}

/** The servers that fetch a source by the rules now, the main server first: a paused server fetches nothing new, and one with no rule reads nothing. */
function fetchedBy(source: string, snapshot: FetchingSnapshot): string[] {
  return [
    ...(mainReads(snapshot, source) ? [MAIN_SERVER] : []),
    ...snapshot.servers.filter((server) => mayRead(snapshot, server, source)).map(({ name }) => name)
  ]
}

/** How much went wrong at a source in the week: what the page puts first. */
const trouble = ({ week }: OutsideSource): number => week.refused + week.failed + week.leftOut + week.noTurn
