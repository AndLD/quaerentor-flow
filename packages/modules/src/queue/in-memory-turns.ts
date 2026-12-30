import {
  BEHIND_POLL_MS,
  BUSY_POLL_MS,
  HOUR_MS,
  MINUTE_MS,
  TICKET_STALE_MS,
  type SourcePause,
  type SourceTurns,
  type TurnAnswer,
  type TurnAsk,
  type Turns,
  type TurnsOverview,
  type TurnTicket
} from '@quaerentor/kernel'

interface Lane {
  nextAt: number
  /** Until when a refusal pauses the lane (28.2); no limit's own pause caps it. */
  haltedUntil: number
  /** The times of the grants of the last minute and of the last hour, in order. */
  minute: number[]
  hour: number[]
  /** When each request on its way would be forgotten if it never said it was done. */
  holders: Map<string, number>
}

interface Line {
  /** The tickets in the order asked, with the time each asked last. */
  readonly tickets: Map<string, number>
  /** When each ticket first asked. */
  readonly since: Map<string, number>
}

/**
 * `Turns` in the memory of one process: the same rules as the Redis adapter, for the tests and for a process whose Redis is away, where the
 * limits hold within the process and no longer between processes.
 */
export class InMemoryTurns implements Turns, TurnsOverview {
  private readonly lines = new Map<string, Line>()
  private readonly lanes = new Map<string, Lane>()

  take(ask: TurnAsk): Promise<TurnAnswer> {
    return Promise.resolve(this.decide(ask))
  }

  release({ source, key, ticket }: TurnTicket, address: string): Promise<void> {
    this.lanes.get(laneOf(source, address, key))?.holders.delete(ticket)
    return Promise.resolve()
  }

  leave({ source, key, ticket }: TurnTicket): Promise<void> {
    const line = this.lines.get(lineOf(source, key))
    line?.tickets.delete(ticket)
    line?.since.delete(ticket)
    return Promise.resolve()
  }

  pause({ source, key }: Pick<TurnTicket, 'source' | 'key'>, address: string, untilMs: number): Promise<void> {
    const lane = this.laneOf(source, address, key)
    lane.haltedUntil = Math.max(lane.haltedUntil, untilMs)
    return Promise.resolve()
  }

  pausedUntil({ source, key }: Pick<TurnTicket, 'source' | 'key'>, address: string, now: number): Promise<number> {
    const until = this.lanes.get(laneOf(source, address, key))?.haltedUntil ?? 0
    return Promise.resolve(until > now ? until : 0)
  }

  overview(now: number): Promise<ReadonlyMap<string, SourceTurns>> {
    const sources = new Map<string, { count: number; oldest: number; pauses: SourcePause[] }>()
    const of = (source: string): { count: number; oldest: number; pauses: SourcePause[] } => {
      const found = sources.get(source) ?? { count: 0, oldest: -1, pauses: [] }
      sources.set(source, found)
      return found
    }
    for (const [id, line] of this.lines) {
      const found = of((JSON.parse(id) as [string, string])[0])
      for (const [ticket, asked] of line.tickets) {
        if (asked < now - TICKET_STALE_MS) continue
        found.count += 1
        const since = line.since.get(ticket) ?? asked
        if (found.oldest < 0 || since < found.oldest) found.oldest = since
      }
    }
    for (const [id, lane] of this.lanes) {
      const [source, address, key] = JSON.parse(id) as [string, string, string]
      if (lane.haltedUntil > now) of(source).pauses.push({ address, key, untilMs: lane.haltedUntil })
    }
    return Promise.resolve(
      new Map(
        [...sources].map(([source, { count, oldest, pauses }]) => [
          source,
          { waiting: { count, longestMs: oldest < 0 ? 0 : Math.max(0, now - oldest) }, pauses }
        ])
      )
    )
  }

  endPauses(source: string): Promise<number> {
    let ended = 0
    for (const [id, lane] of this.lanes) {
      if ((JSON.parse(id) as [string, string, string])[0] !== source || lane.haltedUntil === 0) continue
      lane.haltedUntil = 0
      ended += 1
    }
    return Promise.resolve(ended)
  }

  private decide(ask: TurnAsk): TurnAnswer {
    const { source, key, ticket, now } = ask
    const line = this.lines.get(lineOf(source, key)) ?? {
      tickets: new Map<string, number>(),
      since: new Map<string, number>()
    }
    this.lines.set(lineOf(source, key), line)
    for (const [other, asked] of line.tickets) {
      if (asked >= now - TICKET_STALE_MS) continue
      line.tickets.delete(other)
      line.since.delete(other)
    }
    if (!line.since.has(ticket)) line.since.set(ticket, now)
    // Map keeps the order of insertion: a ticket that asks again keeps its place, and a new one goes last
    line.tickets.set(ticket, now)
    if (line.tickets.keys().next().value !== ticket) return { granted: false, retryInMs: BEHIND_POLL_MS }

    let soonest = Number.POSITIVE_INFINITY
    for (const address of ask.addresses) {
      const lane = this.laneOf(source, address, key)
      const wait = this.waitOf(lane, ask)
      if (wait === 0) {
        this.grant(lane, ask)
        line.tickets.delete(ticket)
        line.since.delete(ticket)
        return { granted: true, address }
      }
      soonest = Math.min(soonest, wait)
    }
    return { granted: false, retryInMs: soonest }
  }

  private laneOf(source: string, address: string, key: string): Lane {
    const id = laneOf(source, address, key)
    const lane = this.lanes.get(id) ?? {
      nextAt: 0,
      haltedUntil: 0,
      minute: [],
      hour: [],
      holders: new Map<string, number>()
    }
    this.lanes.set(id, lane)
    return lane
  }

  /** How long until the limit lets a request go at this lane: 0 when it may go now. */
  private waitOf(lane: Lane, { limit, now, pauseCapMs }: TurnAsk): number {
    let wait = Math.max(Math.min(Math.max(0, lane.nextAt - now), pauseCapMs), lane.haltedUntil - now, 0)
    if (limit.perMinute !== null) wait = Math.max(wait, windowWait(lane.minute, limit.perMinute, MINUTE_MS, now))
    if (limit.perHour !== null) wait = Math.max(wait, windowWait(lane.hour, limit.perHour, HOUR_MS, now))
    if (limit.atOnce !== null) {
      for (const [holder, until] of lane.holders) if (until <= now) lane.holders.delete(holder)
      if (lane.holders.size >= limit.atOnce) wait = Math.max(wait, BUSY_POLL_MS)
    }
    return wait
  }

  private grant(lane: Lane, { limit, pauseMs, now, ticket, holdMs }: TurnAsk): void {
    if (pauseMs > 0) lane.nextAt = now + pauseMs
    if (limit.perMinute !== null) lane.minute.push(now)
    if (limit.perHour !== null) lane.hour.push(now)
    if (limit.atOnce !== null) lane.holders.set(ticket, now + holdMs)
  }
}

const lineOf = (source: string, key: string): string => JSON.stringify([source, key])
const laneOf = (source: string, address: string, key: string): string => JSON.stringify([source, address, key])

/** How long until fewer than `most` of the grants in `times` fall within the last `window`; the times older than that are dropped. */
function windowWait(times: number[], most: number, window: number, now: number): number {
  while (times.length > 0 && (times[0] as number) <= now - window) times.shift()
  if (times.length < most) return 0
  return (times[times.length - most] as number) + window - now
}
