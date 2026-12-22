import {
  MINUTE_SAMPLES_KEPT_MS,
  minuteOf,
  RAW_SAMPLES_KEPT_MS,
  type ResourceSample,
  type ResourceSamples,
  SAMPLE_RESOLUTION,
  type SampleResolution
} from '@quaerentor/kernel'
import { Redis } from 'ioredis'

/** Both keys expire by themselves a little after the longest time that they keep, so a service that stopped sampling leaves nothing. */
const KEY_TTL_SECONDS = Math.ceil(MINUTE_SAMPLES_KEPT_MS / 1000) + 3600
/** An answer that does not come in this time is a queue's server that does not answer. */
const COMMAND_TIMEOUT_MS = 3000

/**
 * Keeps a sample as taken and folds it into its minute in one step, so that two writers cannot lose each other's maximum. A member holds its
 * own time before its figures, so that two minutes of the same figures are two members. ARGV: the time, the minute's start, the oldest time
 * of the raw samples and of the minutes to keep, the expiry in seconds, then the figures (an empty text for one not read).
 */
const RECORD = `
local count = #ARGV - 5
local function join(values)
  local parts = {}
  for i = 1, count do parts[i] = values[i] and string.format('%.0f', values[i]) or '' end
  return table.concat(parts, ',')
end
local fresh = {}
for i = 1, count do fresh[i] = tonumber(ARGV[5 + i]) or false end
redis.call('ZADD', KEYS[1], ARGV[1], ARGV[1] .. '|' .. join(fresh))
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', '(' .. ARGV[3])
local folded = fresh
local held = redis.call('ZRANGEBYSCORE', KEYS[2], ARGV[2], ARGV[2])
if #held > 0 then
  local i = 0
  folded = {}
  for field in string.gmatch(string.match(held[1], '|(.*)$') .. ',', '([^,]*),') do
    i = i + 1
    local old = tonumber(field) or false
    local new = fresh[i]
    if old and new then folded[i] = math.max(old, new) else folded[i] = old or new end
  end
  redis.call('ZREMRANGEBYSCORE', KEYS[2], ARGV[2], ARGV[2])
end
redis.call('ZADD', KEYS[2], ARGV[2], ARGV[2] .. '|' .. join(folded))
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', '(' .. ARGV[4])
redis.call('EXPIRE', KEYS[1], ARGV[5])
redis.call('EXPIRE', KEYS[2], ARGV[5])
return 1
`

/** The member of a sample: `time|figure,figure,…`. */
function parse(member: string): ResourceSample {
  const [time = '', figures = ''] = member.split('|')
  return { at: new Date(Number(time)), values: figures.split(',').map((text) => (text === '' ? null : Number(text))) }
}

/**
 * `ResourceSamples` in the queue's server (task 13.17): two sorted sets scored by time, the last hour as sampled and one entry a minute for 30
 * days. Its own connection gives up on a command in 3 seconds while the server is away, so a sampler never waits long for it.
 */
export class RedisResourceSamples implements ResourceSamples {
  private readonly connection: Redis
  private readonly keys: { readonly raw: string; readonly minute: string }

  /** `prefix` separates the keys of one service, or of one test worker, on a shared Redis. */
  constructor(url: string, prefix = 'quaerentor') {
    this.connection = new Redis(url, {
      maxRetriesPerRequest: 1,
      commandTimeout: COMMAND_TIMEOUT_MS
    })
    // A server that is away shows in the commands that fail, which the sampler logs; the event would only be printed unhandled
    this.connection.on('error', () => undefined)
    this.keys = { raw: `${prefix}:samples:raw`, minute: `${prefix}:samples:minute` }
  }

  async record({ at, values }: ResourceSample): Promise<void> {
    const time = at.getTime()
    await this.connection.eval(
      RECORD,
      2,
      this.keys.raw,
      this.keys.minute,
      time,
      minuteOf(at).getTime(),
      time - RAW_SAMPLES_KEPT_MS,
      time - MINUTE_SAMPLES_KEPT_MS,
      KEY_TTL_SECONDS,
      ...values.map((value) => (value === null ? '' : String(Math.round(value))))
    )
  }

  async read(since: Date, resolution: SampleResolution): Promise<ResourceSample[]> {
    const key = resolution === SAMPLE_RESOLUTION.Raw ? this.keys.raw : this.keys.minute
    return (await this.connection.zrangebyscore(key, since.getTime(), '+inf')).map(parse)
  }

  /** The bytes that the samples take in the server, for the measure of what 30 days cost. */
  async bytes(): Promise<number> {
    const sizes = await Promise.all(
      [this.keys.raw, this.keys.minute].map((key) => this.connection.call('MEMORY', 'USAGE', key))
    )
    return sizes.reduce<number>((sum, size) => sum + Number(size ?? 0), 0)
  }

  async close(): Promise<void> {
    this.connection.disconnect()
    return Promise.resolve()
  }
}
