import { Redis } from 'ioredis'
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
import { KEY_PREFIX } from './key-prefix.js'

/** A server that does not answer in this time is away: the door goes on with the turns of its own process (the door's `FailSafeTurns`). */
const COMMAND_TIMEOUT_MS = 2000
/** The keys of a source that is no longer asked leave by themselves. */
const LINE_TTL_SECONDS = 3600
const LANE_TTL_SECONDS = 3 * 3600
const KEYS_BEFORE_LANES = 4
const KEYS_OF_A_LANE = 5

/**
 * One ask for a turn, in one step that two processes cannot do at once. KEYS: the line of the source (tickets by the order asked), the time each
 * ticket asked last, the counter of the order, the time each ticket first asked (for the page of the admins, 28.5); then, for each address in the order of the choice, five keys: the next free time, the grants of
 * the last minute and of the last hour, the requests on their way, and the time until which a refusal pauses the lane (28.2). ARGV: the time, the ticket, the pause drawn, the most in a minute, in an
 * hour and at once (0 for none), how long a request on its way is held, how old an ask must be to be left, the seconds the keys of a lane live, and the longest pause that the limit allows now.
 * Returns {granted, the lane's number or the wait in milliseconds, whether the ticket is first}.
 */
const TAKE = `
local now = tonumber(ARGV[1])
local ticket = ARGV[2]
local pause = tonumber(ARGV[3])
local perMinute = tonumber(ARGV[4])
local perHour = tonumber(ARGV[5])
local atOnce = tonumber(ARGV[6])
local hold = tonumber(ARGV[7])
local stale = tonumber(ARGV[8])
local laneTtl = tonumber(ARGV[9])
local pauseCap = tonumber(ARGV[10])
local lanes = (#KEYS - ${String(KEYS_BEFORE_LANES)}) / ${String(KEYS_OF_A_LANE)}

local gone = redis.call('ZRANGEBYSCORE', KEYS[2], '-inf', now - stale)
if #gone > 0 then
  for _, id in ipairs(gone) do redis.call('ZREM', KEYS[1], id); redis.call('ZREM', KEYS[4], id) end
  redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now - stale)
end
if not redis.call('ZSCORE', KEYS[1], ticket) then
  redis.call('ZADD', KEYS[1], redis.call('INCR', KEYS[3]), ticket)
end
redis.call('ZADD', KEYS[2], now, ticket)
redis.call('ZADD', KEYS[4], 'NX', now, ticket)
for i = 1, ${String(KEYS_BEFORE_LANES)} do redis.call('EXPIRE', KEYS[i], ${String(LINE_TTL_SECONDS)}) end
if redis.call('ZRANGE', KEYS[1], 0, 0)[1] ~= ticket then return {0, 0, 0} end

local function windowWait(key, most, window)
  redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
  local held = redis.call('ZCARD', key)
  if held < most then return 0 end
  local oldest = redis.call('ZRANGE', key, held - most, held - most, 'WITHSCORES')
  return tonumber(oldest[2]) + window - now
end

local soonest = -1
for lane = 1, lanes do
  local at = ${String(KEYS_BEFORE_LANES)} + (lane - 1) * ${String(KEYS_OF_A_LANE)}
  local nextKey, minuteKey, hourKey, holdKey, haltKey = KEYS[at + 1], KEYS[at + 2], KEYS[at + 3], KEYS[at + 4], KEYS[at + 5]
  local wait = 0
  local nextAt = tonumber(redis.call('GET', nextKey))
  if nextAt and nextAt > now then wait = math.min(nextAt - now, pauseCap) end
  local haltAt = tonumber(redis.call('GET', haltKey))
  if haltAt and haltAt > now then wait = math.max(wait, haltAt - now) end
  if perMinute > 0 then wait = math.max(wait, windowWait(minuteKey, perMinute, ${String(MINUTE_MS)})) end
  if perHour > 0 then wait = math.max(wait, windowWait(hourKey, perHour, ${String(HOUR_MS)})) end
  if atOnce > 0 then
    redis.call('ZREMRANGEBYSCORE', holdKey, '-inf', now)
    if redis.call('ZCARD', holdKey) >= atOnce then wait = math.max(wait, ${String(BUSY_POLL_MS)}) end
  end
  if wait == 0 then
    if pause > 0 then redis.call('SET', nextKey, now + pause, 'PX', pause + 1000) end
    if perMinute > 0 then redis.call('ZADD', minuteKey, now, ticket); redis.call('EXPIRE', minuteKey, laneTtl) end
    if perHour > 0 then redis.call('ZADD', hourKey, now, ticket); redis.call('EXPIRE', hourKey, laneTtl) end
    if atOnce > 0 then redis.call('ZADD', holdKey, now + hold, ticket); redis.call('EXPIRE', holdKey, laneTtl) end
    redis.call('ZREM', KEYS[1], ticket)
    redis.call('ZREM', KEYS[2], ticket)
    redis.call('ZREM', KEYS[4], ticket)
    return {1, lane, 1}
  end
  if soonest < 0 or wait < soonest then soonest = wait end
end
return {0, soonest, 1}
`

/** A refusal's pause: the later of the time stored and the one given, kept a minute past its end. KEYS: the lane's key. ARGV: the time it ends, the time now. */
/**
 * The requests that wait at one line: the tickets that asked within the stale time, and the time the first of them first asked. KEYS: the line's
 * `asked` and `since`. ARGV: the time now, how old an ask may be.
 */
const WAITING = `
local fresh = redis.call('ZRANGEBYSCORE', KEYS[1], tonumber(ARGV[1]) - tonumber(ARGV[2]), '+inf')
local oldest = -1
for _, id in ipairs(fresh) do
  local since = tonumber(redis.call('ZSCORE', KEYS[2], id))
  if since and (oldest < 0 or since < oldest) then oldest = since end
end
return {#fresh, oldest}
`

const PAUSE = `
local until_ = tonumber(ARGV[1])
local current = tonumber(redis.call('GET', KEYS[1]))
if not current or current < until_ then
  redis.call('SET', KEYS[1], until_, 'PX', math.max(until_ - tonumber(ARGV[2]), 0) + 60000)
end
return 1
`

/** Where the keys of the turns live: the line of a source and the lanes of its addresses and keys. Each part is encoded, so none can pass for another. */
const part = (value: string): string => encodeURIComponent(value)

/** A text as a pattern of the keys' scan that names it and nothing else: its glob marks are escaped. */
const globEscaped = (text: string): string => text.replace(/[\\*?[\]]/g, (mark) => `\\${mark}`)

/**
 * `Turns` on the queue's Redis (record 0015): the API, the runner and a second runner share the same lines and limits. Its own connection
 * gives up on a command in 2 seconds, so that a request never waits long for a server that is away.
 */
export class RedisTurns implements Turns, TurnsOverview {
  private readonly connection: Redis

  /** `prefix` separates the keys of one service, or of one test worker, on a shared Redis. */
  constructor(
    url: string,
    private readonly prefix = KEY_PREFIX
  ) {
    this.connection = new Redis(url, {
      maxRetriesPerRequest: 1,
      commandTimeout: COMMAND_TIMEOUT_MS,
      // A process that never asks for a turn (the API, mostly) never opens the connection
      lazyConnect: true
    })
    // A server that is away shows in the commands that fail, which the door answers with its own turns; the event would only be printed unhandled
    this.connection.on('error', () => undefined)
  }

  async take(ask: TurnAsk): Promise<TurnAnswer> {
    const { ticket, limit, addresses } = ask
    const keys = ['line', 'asked', 'order', 'since'].map((name) => this.lineKey(ask, name))
    for (const address of addresses) {
      keys.push(...['next', 'minute', 'hour', 'holders', 'halt'].map((name) => this.laneKey(ask, address, name)))
    }
    const [granted, second, first] = (await this.connection.eval(
      TAKE,
      keys.length,
      ...keys,
      ask.now,
      ticket,
      ask.pauseMs,
      limit.perMinute ?? 0,
      limit.perHour ?? 0,
      limit.atOnce ?? 0,
      ask.holdMs,
      TICKET_STALE_MS,
      LANE_TTL_SECONDS,
      ask.pauseCapMs
    )) as [number, number, number]
    if (granted === 1) return { granted: true, address: addresses[second - 1] as string }
    return { granted: false, retryInMs: first === 0 ? BEHIND_POLL_MS : Math.max(1, second) }
  }

  async release(ticket: TurnTicket, address: string): Promise<void> {
    await this.connection.zrem(this.laneKey(ticket, address, 'holders'), ticket.ticket)
  }

  async leave(ticket: TurnTicket): Promise<void> {
    await this.connection
      .multi()
      .zrem(this.lineKey(ticket, 'line'), ticket.ticket)
      .zrem(this.lineKey(ticket, 'asked'), ticket.ticket)
      .zrem(this.lineKey(ticket, 'since'), ticket.ticket)
      .exec()
  }

  async pause(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, untilMs: number): Promise<void> {
    await this.connection.eval(PAUSE, 1, this.laneKey(ticket, address, 'halt'), untilMs, Date.now())
  }

  async pausedUntil(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, now: number): Promise<number> {
    const stored = await this.connection.get(this.laneKey(ticket, address, 'halt'))
    const until = stored === null ? 0 : Number(stored)
    return Number.isFinite(until) && until > now ? until : 0
  }

  async overview(now: number): Promise<ReadonlyMap<string, SourceTurns>> {
    const sources = new Map<string, { count: number; oldest: number; pauses: SourcePause[] }>()
    const of = (source: string): { count: number; oldest: number; pauses: SourcePause[] } => {
      const found = sources.get(source) ?? { count: 0, oldest: -1, pauses: [] }
      sources.set(source, found)
      return found
    }
    for (const key of await this.keysOf(`${globEscaped(this.prefix)}:outside:*`)) {
      const [, source, ...rest] = key.slice(this.prefix.length + 1).split(':')
      if (source === undefined) continue
      if (rest.length === 2 && rest[1] === 'asked') {
        const [fresh, since] = (await this.connection.eval(
          WAITING,
          2,
          key,
          key.replace(/:asked$/, ':since'),
          now,
          TICKET_STALE_MS
        )) as [number, number]
        const found = of(decodeURIComponent(source))
        found.count += fresh
        if (since >= 0 && (found.oldest < 0 || since < found.oldest)) found.oldest = since
      } else if (rest.length === 3 && rest[2] === 'halt') {
        const until = Number(await this.connection.get(key))
        if (Number.isFinite(until) && until > now) {
          of(decodeURIComponent(source)).pauses.push({
            address: decodeURIComponent(rest[0] as string),
            key: decodeURIComponent(rest[1] as string),
            untilMs: until
          })
        }
      }
    }
    return new Map(
      [...sources].map(([source, { count, oldest, pauses }]) => [
        source,
        { waiting: { count, longestMs: oldest < 0 ? 0 : Math.max(0, now - oldest) }, pauses }
      ])
    )
  }

  async endPauses(source: string): Promise<number> {
    const halts = await this.keysOf(`${globEscaped(this.prefix)}:outside:${globEscaped(part(source))}:*:*:halt`)
    return halts.length === 0 ? 0 : await this.connection.del(...halts)
  }

  /** Every key that the pattern names, by a scan: the keys of the turns are few and the scan reads them in pages. */
  private async keysOf(pattern: string): Promise<string[]> {
    const found: string[] = []
    let cursor = '0'
    do {
      const [next, keys] = await this.connection.scan(cursor, 'MATCH', pattern, 'COUNT', 500)
      cursor = next
      found.push(...keys)
    } while (cursor !== '0')
    return [...new Set(found)]
  }

  async close(): Promise<void> {
    this.connection.disconnect()
    return Promise.resolve()
  }

  private lineKey({ source, key }: Pick<TurnTicket, 'source' | 'key'>, name: string): string {
    return `${this.prefix}:outside:${part(source)}:${part(key)}:${name}`
  }

  private laneKey({ source, key }: Pick<TurnTicket, 'source' | 'key'>, address: string, name: string): string {
    return `${this.prefix}:outside:${part(source)}:${part(address)}:${part(key)}:${name}`
  }
}
