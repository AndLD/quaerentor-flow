import { randomUUID } from 'node:crypto'
import { Redis } from 'ioredis'
import { FETCHER_CHECK_OUTCOME } from '@quaerentor/kernel'
import { RedisFetcherChecks } from '../../../../src/queue/redis-fetcher-checks.js'
import { RedisFetcherLoad } from '../../../../src/queue/redis-fetcher-load.js'

const redisUrl = process.env['TEST_REDIS_URL'] ?? ''
const settle = (ms = 100): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

describe('what the admin area and the runners say to each other on a real Redis', () => {
  const closers: (() => Promise<void> | void)[] = []
  let prefix: string

  beforeEach(() => {
    prefix = `test-${process.env['JEST_WORKER_ID'] ?? '1'}-links-${randomUUID()}`
  })

  afterEach(async () => {
    for (const close of closers.splice(0)) await close()
  })

  describe('the checks of the fetching servers', () => {
    const checks = (now?: () => number): RedisFetcherChecks => new RedisFetcherChecks(redisUrl, prefix, now)

    it('hands a check from the API to a runner and brings its answer back', async () => {
      const area = checks()
      const runner = checks()
      const asked: string[] = []
      const serving = runner.serve((ask) => {
        asked.push(`${ask.name} ${String(ask.trustNewCertificate)}`)
        return Promise.resolve({ outcome: FETCHER_CHECK_OUTCOME.Ok, pinned: true, detail: 'fine' })
      })
      closers.push(() => serving.stop())

      const result = await area.ask({ name: 'second', trustNewCertificate: true }, 5000)

      expect(result).toEqual({ outcome: 'ok', pinned: true, detail: 'fine' })
      expect(asked).toEqual(['second true'])
    })

    it('says no runner took it when none serves, and leaves no ask for a runner that comes later', async () => {
      const area = checks()

      const result = await area.ask({ name: 'second', trustNewCertificate: false }, 400)

      expect(result).toEqual({ outcome: FETCHER_CHECK_OUTCOME.NoRunner })
      const asked: string[] = []
      const serving = checks().serve((ask) => {
        asked.push(ask.name)
        return Promise.resolve({ outcome: FETCHER_CHECK_OUTCOME.Ok })
      })
      closers.push(() => serving.stop())
      await settle(500)
      expect(asked).toEqual([])
    })

    it('does not take up an ask that has waited past the time of the page that made it', async () => {
      const direct = new Redis(redisUrl)
      closers.push(() => {
        direct.disconnect()
      })
      await direct.lpush(
        `${prefix}:fetcher-checks`,
        JSON.stringify({ id: randomUUID(), at: Date.now() - 60_000, name: 'second', trustNewCertificate: false })
      )
      const asked: string[] = []
      const serving = checks().serve((ask) => {
        asked.push(ask.name)
        return Promise.resolve({ outcome: FETCHER_CHECK_OUTCOME.Ok })
      })
      closers.push(() => serving.stop())

      await settle(500)

      expect(asked).toEqual([])
    })

    it('goes on serving when the handler is slow, one ask after the other', async () => {
      const area = checks()
      const order: string[] = []
      const serving = checks().serve(async (ask) => {
        order.push(`begin ${ask.name}`)
        await settle(50)
        order.push(`end ${ask.name}`)
        return { outcome: FETCHER_CHECK_OUTCOME.Ok }
      })
      closers.push(() => serving.stop())

      await Promise.all([
        area.ask({ name: 'one', trustNewCertificate: false }, 5000),
        area.ask({ name: 'two', trustNewCertificate: false }, 5000)
      ])

      expect(order).toHaveLength(4)
      expect(order[0]?.startsWith('begin')).toBe(true)
      expect(order[1]?.startsWith('end')).toBe(true)
    })
  })

  describe('the requests that the servers have not finished', () => {
    const load = (now?: () => number): RedisFetcherLoad => {
      const made = new RedisFetcherLoad(redisUrl, prefix, now)
      closers.push(() => {
        made.close()
      })
      return made
    }

    it('sums what every process holds open for a server, and forgets a server that has none', async () => {
      const first = load()
      const second = load()
      const area = load()

      first.record('alpha', 2)
      second.record('alpha', 3)
      second.record('beta', 1)
      await settle()
      expect(await area.all()).toEqual(
        new Map([
          ['alpha', 5],
          ['beta', 1]
        ])
      )

      first.record('alpha', 0)
      await settle()
      expect((await area.all()).get('alpha')).toBe(3)
    })

    it('forgets what a process that stopped writing held open, after a minute and a half', async () => {
      let now = 1_000_000
      const runner = load(() => now)
      const area = load(() => now)
      runner.record('alpha', 4)
      await settle()
      expect((await area.all()).get('alpha')).toBe(4)

      now += 100_000

      expect((await area.all()).get('alpha')).toBeUndefined()
    })
  })
})
