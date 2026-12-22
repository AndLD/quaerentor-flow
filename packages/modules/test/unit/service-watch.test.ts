import { jest } from '@jest/globals'
import { SERVICE_CHECK_REASON, type ServiceCheckReason, serviceWatchQueue } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { API_KEY_VERDICT, type ApiKeyVerdict } from '../../src/accounts/index.js'
import { alarmOf, endedAlarmOf } from '../../src/notifications/application/alarms.js'
import { createLogger } from '../../src/logging/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { serviceKeyPlace, type StoredServiceKey } from '../../src/service-keys/index.js'
import { ServiceWatch } from '../../src/service-watch/application/service-watch.js'
import { HttpBotApi } from '../../src/service-bot/infrastructure/http-bot-api.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { MemoryServiceKeys } from '../support/memory-service-keys.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

const NOW = new Date('2026-12-21T12:00:00Z')
const cipher = new FakeCipher()

const keyOf = (id: string, over: Partial<StoredServiceKey> = {}): StoredServiceKey => ({
  id,
  provider: 'tavily',
  label: id,
  record: cipher.encrypt(`tvly-${id}`, serviceKeyPlace(id)),
  hint: 'hint',
  fingerprint: id,
  keyId: 'current',
  cap: 10,
  prices: { inputPerMillionTokens: 0, outputPerMillionTokens: 0, perRequest: 0 },
  createdAt: NOW,
  ...over
})

interface SetUp {
  keys: MemoryServiceKeys
  notifier: RecordingNotifier
  checked: [string, string | null][]
  queue: InMemoryJobQueue
  watch: (withBot?: boolean) => ServiceWatch
  failBot: (reason: ServiceCheckReason | null) => void
  /** Lets the minutes pass, to the next look. */
  later: (minutes: number) => void
  /** What the watch told of the digests: the service bot down or well, and the sweeps. */
  digested: (boolean | 'sweep')[]
  failSweep: () => void
}

const setUp = (verdicts: Record<string, ApiKeyVerdict> = {}): SetUp => {
  const keys = new MemoryServiceKeys()
  const notifier = new RecordingNotifier()
  const checked: [string, string | null][] = []
  let now = NOW
  // What the store keeps of each target: when it last passed and last failed
  const seen = new Map<string, { okAt?: Date; badAt?: Date }>()
  let botReason: ServiceCheckReason | null = null
  const bot = { check: () => Promise.resolve(botReason) }
  const queue = new InMemoryJobQueue()
  const digested: (boolean | 'sweep')[] = []
  let sweeps = true
  const digests = {
    sweep: () => {
      if (!sweeps) return Promise.reject(new Error('the store'))
      digested.push('sweep')
      return Promise.resolve({ paused: digested.length === 1 ? 1 : 0, resumed: 0 })
    },
    serviceBot: (down: boolean) => Promise.resolve(void digested.push(down))
  }
  const watch = (withBot = true): ServiceWatch =>
    new ServiceWatch(
      keys,
      cipher,
      { verdictOf: (_provider, key) => Promise.resolve(verdicts[key] ?? API_KEY_VERDICT.Valid) },
      withBot ? bot : null,
      {
        lastFailure: (target) => {
          const { okAt, badAt } = seen.get(target) ?? {}
          return Promise.resolve(badAt !== undefined && (okAt === undefined || badAt > okAt) ? badAt : null)
        },
        record: (target, at, reason) => {
          checked.push([target, reason])
          seen.set(target, { ...seen.get(target), ...(reason === null ? { okAt: at } : { badAt: at }) })
          return Promise.resolve()
        }
      },
      notifier,
      queue,
      { now: () => now },
      createLogger({ service: 'runner', level: 'silent' }),
      digests
    )
  return {
    keys,
    notifier,
    checked,
    queue,
    watch,
    digested,
    failSweep: () => {
      sweeps = false
    },
    failBot: (reason) => {
      botReason = reason
    },
    later: (minutes) => {
      now = new Date(now.getTime() + minutes * 60_000)
    }
  }
}

describe('the watch over the digests', () => {
  it('tells the users of a digest while the bot fails its check, and that it is well again', async () => {
    const { watch, failBot, digested } = setUp()

    failBot(SERVICE_CHECK_REASON.Refused)
    await watch().look()
    failBot(null)
    await watch().look()
    await watch(false).look()

    expect(digested).toEqual([true, false])
  })

  it('sweeps the bots of the digests, and a sweep that fails stops nothing', async () => {
    const { watch, digested, failSweep } = setUp()

    await watch().sweepDigests()
    await watch().sweepDigests()
    failSweep()
    await expect(watch().sweepDigests()).resolves.toBeUndefined()

    expect(digested).toEqual(['sweep', 'sweep'])
  })

  it('schedules the sweep each minute beside the look', async () => {
    const { watch, queue } = setUp()

    await watch().schedule()

    expect((await queue.scheduleIds(serviceWatchQueue)).length).toBe(2)
  })
})

describe('the watch over the service’s keys and bot', () => {
  it('checks each key and the bot, and tells the admins of a check that fails, until it passes again', async () => {
    const verdicts: Record<string, ApiKeyVerdict> = { 'tvly-a': API_KEY_VERDICT.Refused }
    const { keys, notifier, checked, watch, failBot, later } = setUp(verdicts)
    await keys.add(keyOf('a'))
    await keys.add(keyOf('b', { record: 'broken' }))
    failBot(SERVICE_CHECK_REASON.Unavailable)

    await watch().look()

    expect(checked).toEqual([
      ['a', 'refused'],
      ['b', 'unavailable'],
      ['telegram-bot', 'unavailable']
    ])
    // A refused key is told at once, and what is unavailable when the next look finds it so too
    expect([...notifier.raised.keys()]).toEqual(['service-check:a'])
    later(15)
    await watch().look()
    expect([...notifier.raised.keys()]).toEqual(['service-check:a', 'service-check:b', 'service-check:telegram-bot'])
    expect(notifier.raised.get('service-check:a')).toMatchObject({
      kind: NOTIFICATION_KIND.ServiceCheckFailed,
      params: { name: 'tavily key “a”' }
    })

    verdicts['tvly-a'] = API_KEY_VERDICT.QuotaUsedUp
    failBot(null)
    later(15)
    await watch().look()
    expect(notifier.ended).toEqual(expect.arrayContaining(['service-check:a', 'service-check:telegram-bot']))
  })

  it('raises nothing for one look that finds a check unavailable, and raises it when the next look finds it so too', async () => {
    const { notifier, checked, watch, failBot, later } = setUp()
    failBot(SERVICE_CHECK_REASON.Unavailable)

    await watch().look()
    // The look is kept, as a fact, but nobody is told
    expect(checked).toEqual([['telegram-bot', 'unavailable']])
    expect(notifier.raised.size).toBe(0)

    later(15)
    await watch().look()
    expect([...notifier.raised.keys()]).toEqual(['service-check:telegram-bot'])
    expect(notifier.ended).toEqual([])

    // It goes on as one alarm, and a passed look ends it
    later(15)
    await watch().look()
    expect(notifier.raised.size).toBe(1)
    failBot(null)
    later(15)
    await watch().look()
    expect(notifier.ended).toEqual(['service-check:telegram-bot'])
  })

  it('forgets a single failed look that a passed one follows, and one that is too old to be the look before', async () => {
    const { notifier, watch, failBot, later } = setUp()

    failBot(SERVICE_CHECK_REASON.Unavailable)
    await watch().look()
    failBot(null)
    later(15)
    await watch().look()
    failBot(SERVICE_CHECK_REASON.Unavailable)
    later(15)
    await watch().look()
    expect(notifier.raised.size).toBe(0)

    // The runner was away for hours: the look before is not the one before this
    later(300)
    await watch().look()
    expect(notifier.raised.size).toBe(0)
  })

  it('tells the digests only of a bot that fails for good, and a bot that is refused is raised at once', async () => {
    const { notifier, watch, failBot, later, digested } = setUp()
    failBot(SERVICE_CHECK_REASON.Unavailable)

    await watch().look()
    expect(digested).toEqual([])
    later(15)
    await watch().look()
    expect(digested).toEqual([true])

    failBot(null)
    later(15)
    await watch().look()
    failBot(SERVICE_CHECK_REASON.Refused)
    later(15)
    await watch().look()
    expect(notifier.raised.has('service-check:telegram-bot')).toBe(true)
    expect(digested).toEqual([true, false, true])
  })

  it('raises a key that is refused at the first look', async () => {
    const { keys, notifier, watch } = setUp({ 'tvly-a': API_KEY_VERDICT.Refused })
    await keys.add(keyOf('a'))

    await watch(false).look()

    expect([...notifier.raised.keys()]).toEqual(['service-check:a'])
  })

  it('tells of a key at four fifths of its cap, and at its end, and ends both with the period', async () => {
    const { keys, notifier, watch } = setUp()
    await keys.add(keyOf('near'))
    await keys.add(keyOf('spent'))
    await keys.add(keyOf('out', { out: { reason: 'spent', period: '2026-12' } }))
    for (let asked = 0; asked < 8; asked += 1) await keys.reserve('near', '2026-12', 10)
    for (let asked = 0; asked < 10; asked += 1) await keys.reserve('spent', '2026-12', 10)

    await watch(false).look()

    expect([...notifier.raised.keys()].sort()).toEqual([
      'service-key-cap:near',
      'service-key-cap:out',
      'service-key-cap:spent',
      'service-key-spent:out',
      'service-key-spent:spent'
    ])
    expect(notifier.raised.get('service-key-cap:near')).toMatchObject({ params: { percent: 80 } })
    expect(notifier.raised.get('service-key-cap:spent')).toMatchObject({ params: { percent: 100 } })
    expect(notifier.ended).toEqual(expect.arrayContaining(['service-key-spent:near', 'service-check:near']))
  })

  it('looks at the other keys and the bot where the store fails for one', async () => {
    const { keys, checked, watch } = setUp()
    await keys.add(keyOf('a'))
    await keys.add(keyOf('b'))
    const usageOf = keys.usageOf.bind(keys)
    jest.spyOn(keys, 'usageOf').mockImplementation((id, period) => {
      // A rejection that is no error at all is logged too
      if (id === 'a') return Promise.reject(new Error('the store is down'))
      return usageOf(id, period)
    })

    await watch().look()

    expect(checked.map(([target]) => target)).toEqual(['a', 'b', 'telegram-bot'])
  })

  it('goes on past a failure that is no error', async () => {
    const { keys, checked, watch } = setUp()
    await keys.add(keyOf('a'))
    jest.spyOn(keys, 'usageOf').mockRejectedValue('gone')

    await watch().look()

    expect(checked.map(([target]) => target)).toEqual(['a', 'telegram-bot'])
  })

  it('looks on its schedule', async () => {
    const { watch, queue } = setUp()
    const schedule = jest.spyOn(queue, 'schedule')

    await watch().schedule()

    expect(schedule).toHaveBeenCalledWith(serviceWatchQueue, 'look', expect.anything(), { task: 'look' })
  })

  it('says in the alarm chat what failed and what has room again, with no key', () => {
    const params = { name: 'tavily key “a”', percent: 80 }
    for (const kind of [
      NOTIFICATION_KIND.ServiceCheckFailed,
      NOTIFICATION_KIND.ServiceKeyNearCap,
      NOTIFICATION_KIND.ServiceKeySpent
    ]) {
      expect(alarmOf({ kind, params })).toContain('tavily key “a”')
      expect(endedAlarmOf({ kind, params })).toContain('tavily key “a”')
    }
  })
})

describe('the check of the service’s bot', () => {
  const answers = (response: () => Promise<Response>): HttpBotApi => {
    globalThis.fetch = response
    return new HttpBotApi('http://localhost:1', 'token')
  }
  const real = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = real
  })

  it.each([
    ['answers', () => Promise.resolve(Response.json({ ok: true, result: {} })), null],
    ['refuses the token', () => Promise.resolve(Response.json({ ok: false }, { status: 401 })), 'refused'],
    ['fails', () => Promise.resolve(Response.json({ ok: false }, { status: 500 })), 'unavailable'],
    ['cannot be reached', () => Promise.reject(new Error('down')), 'unavailable']
  ])('says what to make of Telegram that %s', async (_of, response, reason) => {
    expect(await answers(response).check()).toBe(reason)
  })
})

describe('the requests of the service’s bot that get no answer', () => {
  const TOKEN = '123:secret-token'
  const real = globalThis.fetch
  const stale = (): Error =>
    Object.assign(new TypeError('fetch failed'), {
      cause: Object.assign(new Error(`other side closed http://localhost:1/bot${TOKEN}/getMe`), {
        name: 'SocketError',
        code: 'UND_ERR_SOCKET'
      })
    })
  const ok = (result: unknown = {}): Promise<Response> => Promise.resolve(Response.json({ ok: true, result }))
  /** A fetch that fails as many times as it is told to, with the error, and then answers. */
  const failing = (times: number, error: Error = stale()): { calls: string[] } => {
    const calls: string[] = []
    globalThis.fetch = (input) => {
      calls.push(typeof input === 'string' ? input.replace(TOKEN, '<token>') : '')
      return calls.length <= times ? Promise.reject(error) : ok([])
    }
    return { calls }
  }
  const api = (): HttpBotApi => new HttpBotApi('http://localhost:1', TOKEN)
  afterEach(() => {
    globalThis.fetch = real
  })

  it('asks getMe again at once when the first got no answer, as over a connection that Telegram closed', async () => {
    const { calls } = failing(1)

    await expect(api().check()).resolves.toBeNull()
    expect(calls).toEqual(['http://localhost:1/bot<token>/getMe', 'http://localhost:1/bot<token>/getMe'])
  })

  it('finds the bot unavailable when both asks get no answer', async () => {
    const { calls } = failing(2)

    await expect(api().check()).resolves.toBe('unavailable')
    expect(calls).toHaveLength(2)
  })

  it('asks the long poll again once too, and reads its updates', async () => {
    const { calls } = failing(1)

    await expect(api().updates(0, 30, new AbortController().signal)).resolves.toEqual([])
    expect(calls).toHaveLength(2)
  })

  it('never asks sendMessage again, as the message may have been delivered', async () => {
    const { calls } = failing(1)

    await expect(api().send('1', 'hi')).rejects.toThrow('Telegram could not be reached for sendMessage')
    expect(calls).toHaveLength(1)
  })

  it('does not ask again when a wait ran out or the poll was stopped', async () => {
    const { calls } = failing(1, new DOMException('timed out', 'TimeoutError'))
    const stopped = new AbortController()
    stopped.abort()

    await expect(api().updates(0, 30, stopped.signal)).rejects.toThrow('TimeoutError')
    expect(calls).toHaveLength(1)
  })

  it('says why in its error with the name and the code of the cause, and never with the address or the token', async () => {
    const messageOf = (call: () => Promise<unknown>): Promise<string> =>
      call().then(
        () => 'answered',
        (caught: unknown) => (caught as Error).message
      )
    failing(2)
    const sent = await messageOf(() => api().send('1', 'hi'))
    failing(2)
    const polled = await messageOf(() => api().updates(0, 30, new AbortController().signal))

    expect(sent).toBe('Telegram could not be reached for sendMessage: SocketError UND_ERR_SOCKET')
    expect(polled).toBe('Telegram could not be reached for getUpdates: SocketError UND_ERR_SOCKET')
    expect(sent + polled).not.toMatch(/secret|localhost/)
  })
})
