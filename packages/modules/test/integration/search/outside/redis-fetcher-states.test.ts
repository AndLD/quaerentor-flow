import { randomUUID } from 'node:crypto'
import { RedisFetcherStates, STATE_WRITE_EVERY_MS } from '../../../../src/queue/redis-fetcher-states.js'

const redisUrl = process.env['TEST_REDIS_URL'] ?? ''
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 100))

describe('the state of the fetching servers on a real Redis', () => {
  const closers: (() => void)[] = []
  let prefix: string

  beforeEach(() => {
    prefix = `test-${process.env['JEST_WORKER_ID'] ?? '1'}-states-${randomUUID()}`
  })

  afterEach(() => {
    for (const close of closers.splice(0)) close()
  })

  const states = (now: () => number): RedisFetcherStates => {
    const made = new RedisFetcherStates(redisUrl, prefix, now)
    closers.push(() => {
      made.close()
    })
    return made
  }

  it('is written by a process that asks a server and read by the admin area, with the time it began', async () => {
    let now = 10_000
    const runner = states(() => now)
    const area = states(() => now)

    runner.record('alpha', true)
    await settle()
    now += 1000
    runner.record('alpha', false)
    await settle()

    expect((await area.all()).get('alpha')).toEqual({ answers: false, since: 11_000, at: 11_000 })
  })

  it('writes what did not change once in a while only, so that a busy runner does not write at each request', async () => {
    let now = 10_000
    const runner = states(() => now)
    const area = states(() => now)
    runner.record('alpha', true)
    await settle()

    now += STATE_WRITE_EVERY_MS - 1
    runner.record('alpha', true)
    await settle()
    expect((await area.all()).get('alpha')?.at).toBe(10_000)

    now += 1
    runner.record('alpha', true)
    await settle()
    expect((await area.all()).get('alpha')).toEqual({ answers: true, since: 10_000, at: 10_000 + STATE_WRITE_EVERY_MS })
  })

  it('reads a state that is not one as nothing', async () => {
    const area = states(() => 1)
    const { Redis } = await import('ioredis')
    const raw = new Redis(redisUrl)
    await raw.hset(`${prefix}:fetcher-states`, 'broken', 'not json', 'wrong', '{"answers":1}')
    raw.disconnect()

    expect((await area.all()).size).toBe(0)
  })
})

describe('the state of the fetching servers while Redis is away', () => {
  it('loses a state that cannot be written and never fails the request that saw it, and says nothing is known when it is read', async () => {
    const away = new RedisFetcherStates('redis://127.0.0.1:1', 'test-away')

    expect(() => {
      away.record('alpha', true)
    }).not.toThrow()
    await settle()
    await expect(away.all()).rejects.toThrow()
    away.close()
  })
})
