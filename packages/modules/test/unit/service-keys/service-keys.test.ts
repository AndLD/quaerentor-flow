import 'reflect-metadata'
import { jest } from '@jest/globals'
import { RUN_TRIGGER, ServiceKeysExhausted, type Logger } from '@quaerentor/kernel'
import { RUN_KEYS, RunKeys, SERVICE_KEY_HELD } from '../../../src/service-keys/application/run-keys.js'
import { SERVICE_KEY_POOL, ServiceKeyPool } from '../../../src/service-keys/application/service-key-pool.js'
import { SERVICE_KEY_FAILURE, ServiceKeys } from '../../../src/service-keys/application/service-keys.js'
import { costOf, keyPeriodOf } from '../../../src/service-keys/application/service-key.js'
import { keyedFetch, type KeyedRequests, RunKeysModule } from '../../../src/service-keys/index.js'
import { FakeCipher } from '../../support/fake-cipher.js'
import { keysAre } from '../../support/key-check.js'
import { MemoryServiceKeys } from '../../support/memory-service-keys.js'

const FIRST = 'AIza-first-secret'
const SECOND = 'AIza-second-secret'
const URL_OF = 'https://gemini.example/v1beta/models/m:generateContent'
/** 09:00 UTC is 01:00 in California: Gemini's day is the 21st */
const NOW = new Date('2026-12-21T09:00:00Z')

const warnings: object[] = []
const log: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: (fields) => void warnings.push(fields),
  error: () => undefined
}

let clockNow = NOW
const clock = { now: (): Date => clockNow }

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const answered = (): Response =>
  json(200, { usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 5 } })
const quota = (id: string): Response =>
  json(429, { error: { message: 'exhausted', details: [{ violations: [{ quotaId: id }] }] } })

async function setUp(): Promise<{
  store: MemoryServiceKeys
  keys: ServiceKeys
  pool: ServiceKeyPool
  ids: string[]
}> {
  clockNow = NOW
  const store = new MemoryServiceKeys()
  let count = 0
  const keys = new ServiceKeys(store, new FakeCipher(), keysAre(), clock, () => `key-${String(++count)}`)
  const ids: string[] = []
  for (const [key, cap] of [
    [FIRST, 5],
    [SECOND, 3]
  ] as const) {
    const added = await keys.add({
      provider: 'gemini',
      label: key.slice(-12),
      key,
      cap,
      prices: { inputPerMillionTokens: 1_000_000, outputPerMillionTokens: 2_000_000 }
    })
    if (added.ok) ids.push(added.value)
  }
  return { store, keys, pool: new ServiceKeyPool(store, new FakeCipher(), clock, log), ids }
}

/** A provider that answers by the key that asks, and keeps what it was asked with. */
function provider(answers: Record<string, () => Response>): { send: KeyedRequests; asked: string[] } {
  const asked: string[] = []
  return {
    asked,
    send: (_url, init) => {
      const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
      asked.push(key)
      return Promise.resolve((answers[key] ?? answered)())
    }
  }
}

const request = { method: 'POST', headers: { 'x-goog-api-key': SERVICE_KEY_HELD }, body: '{}' }

describe("the service's keys", () => {
  it('counts a day of Gemini by the Pacific time and a month of Tavily', () => {
    expect(keyPeriodOf('gemini', new Date('2026-12-21T07:59:00Z'))).toBe('2026-12-20')
    expect(keyPeriodOf('gemini', new Date('2026-12-21T08:00:00Z'))).toBe('2026-12-21')
    expect(keyPeriodOf('tavily', new Date('2026-12-31T23:00:00Z'))).toBe('2026-12')
    expect(
      costOf(
        { inputPerMillionTokens: 100_000, outputPerMillionTokens: 400_000, perRequest: 5 },
        {
          input: 1_000,
          output: 100
        }
      )
    ).toBe(145)
  })

  it('keeps a key encrypted, checked with its provider, and shows it by its last characters only', async () => {
    const { store, keys } = await setUp()

    expect(JSON.stringify([...store.keys.values()])).not.toContain(FIRST)
    const listed = await keys.list()
    expect(listed.map(({ hint, cap, period }) => ({ hint, cap, period }))).toEqual([
      { hint: '…cret', cap: 5, period: '2026-12-21' },
      { hint: '…cret', cap: 3, period: '2026-12-21' }
    ])
    expect(JSON.stringify(listed)).not.toContain('AIza')
  })

  it('adds no key that its provider refuses or cannot be asked about, nor without the public key', async () => {
    const store = new MemoryServiceKeys()
    const of = (verdict: 'refused' | 'unavailable', encrypter: FakeCipher | null): ServiceKeys =>
      new ServiceKeys(store, encrypter, keysAre(verdict), clock, () => 'id')

    expect(await of('refused', new FakeCipher()).add({ provider: 'gemini', label: 'a', key: 'k' })).toEqual({
      ok: false,
      error: SERVICE_KEY_FAILURE.Refused
    })
    expect(await of('unavailable', new FakeCipher()).add({ provider: 'gemini', label: 'a', key: 'k' })).toEqual({
      ok: false,
      error: SERVICE_KEY_FAILURE.Unavailable
    })
    expect(await of('refused', null).add({ provider: 'gemini', label: 'a', key: 'k' })).toEqual({
      ok: false,
      error: SERVICE_KEY_FAILURE.NotConfigured
    })
    expect(store.keys.size).toBe(0)
  })

  it('takes the key with the most of its cap left, never passes a cap, and counts what an answer used', async () => {
    const { pool, keys } = await setUp()
    const { send, asked } = provider({})
    const ask = keyedFetch(pool, 'gemini', send)

    for (let request_ = 0; request_ < 8; request_++) await ask(URL_OF, request)
    await expect(ask(URL_OF, request)).rejects.toThrow(ServiceKeysExhausted)

    expect(asked.filter((key) => key === FIRST)).toHaveLength(5)
    expect(asked.filter((key) => key === SECOND)).toHaveLength(3)
    expect(asked).not.toContain(SERVICE_KEY_HELD)
    expect(await pool.hasRoom('gemini')).toBe(false)
    const [first] = await keys.list()
    expect(first?.usage).toEqual({ requests: 5, botRequests: 0, inputTokens: 500, outputTokens: 125, costMicros: 750 })
  })

  it('gives the room back when the period begins again', async () => {
    const { pool } = await setUp()
    const ask = keyedFetch(pool, 'gemini', provider({}).send)
    for (let count = 0; count < 8; count++) await ask(URL_OF, request)

    clockNow = new Date('2026-12-22T09:00:00Z')

    expect(await pool.hasRoom('gemini')).toBe(true)
  })

  it.each([
    ['refused', () => json(403, { error: { message: `key ${FIRST} is blocked` } }), 'refused'],
    [
      'an unknown key',
      () => json(400, { error: { message: 'bad', details: [{ reason: 'API_KEY_INVALID' }] } }),
      'refused'
    ],
    ['out of its quota of the day', () => quota('GenerateRequestsPerDayPerProjectPerModel'), 'spent']
  ])('takes a key that is %s out of use and goes on with the next', async (_name, refusal, reason) => {
    const { pool, keys } = await setUp()
    const { send, asked } = provider({ [FIRST]: refusal })
    warnings.length = 0

    const response = await keyedFetch(pool, 'gemini', send)(URL_OF, request)

    expect(response.status).toBe(200)
    expect(asked).toEqual([FIRST, SECOND])
    const [first] = await keys.list()
    expect(first?.outFor).toBe(reason)
    expect(JSON.stringify(warnings)).not.toContain('AIza')
  })

  it('adds no key twice, whatever it is called', async () => {
    const { keys, store } = await setUp()

    expect(await keys.add({ provider: 'gemini', label: 'again', key: FIRST })).toEqual({
      ok: false,
      error: SERVICE_KEY_FAILURE.Known
    })
    expect(store.keys.size).toBe(2)
  })

  it('keeps a spent key out until its period begins again, and a refused one until it is put back', async () => {
    const { pool, keys } = await setUp()
    const refused = (): Response => json(401, {})
    const spent = (): Response => quota('GenerateRequestsPerDayPerProjectPerModel')
    await keyedFetch(pool, 'gemini', provider({ [FIRST]: refused, [SECOND]: spent }).send)(URL_OF, request)

    clockNow = new Date('2026-12-22T09:00:00Z')

    expect((await keys.list()).map(({ outFor }) => outFor)).toEqual(['refused', undefined])
  })

  it('uses a key that is out again once an admin puts it back', async () => {
    const { pool, keys, ids } = await setUp()
    await keyedFetch(pool, 'gemini', provider({ [FIRST]: () => json(401, {}) }).send)(URL_OF, request)

    expect(await keys.putBack(ids[0] ?? '')).toBe(true)
    expect((await keys.list())[0]?.outFor).toBeUndefined()
    expect(await keys.putBack('no-such')).toBe(false)
    expect(await keys.remove(ids[0] ?? '')).toBe(true)
  })

  it('passes a limit of a minute to the other key without taking one out, and answers the last refusal without a key', async () => {
    const { pool, keys } = await setUp()
    const limited = (): Response => quota('GenerateRequestsPerMinutePerProject')
    const { send, asked } = provider({ [FIRST]: limited, [SECOND]: () => json(429, { error: { message: SECOND } }) })

    const response = await keyedFetch(pool, 'gemini', send)(URL_OF, request)

    expect(response.status).toBe(429)
    expect(await response.text()).not.toContain('AIza')
    expect(asked).toEqual([FIRST, SECOND])
    expect((await keys.list()).map(({ outFor }) => outFor)).toEqual([undefined, undefined])
  })

  it('returns an answer that says nothing of the key as it is, and tries no other', async () => {
    const { pool } = await setUp()
    const { send, asked } = provider({ [FIRST]: () => json(503, { error: { message: 'overloaded' } }) })

    expect((await keyedFetch(pool, 'gemini', send)(URL_OF, request)).status).toBe(503)
    expect(asked).toEqual([FIRST])
  })

  it('sends a Tavily key as a bearer, and takes a key past its limit out', async () => {
    const { pool, keys } = await setUp()
    await keys.add({ provider: 'tavily', label: 'one', key: 'tvly-one', prices: { perRequest: 8000 } })
    await keys.add({ provider: 'tavily', label: 'two', key: 'tvly-two', cap: 2 })
    const asked: string[] = []
    const ask = keyedFetch(pool, 'tavily', (_url, init) => {
      asked.push(new Headers(init.headers).get('authorization') ?? '')
      return Promise.resolve(json(asked.length === 1 ? 432 : 200, {}))
    })

    await ask('https://tavily.example/search', { method: 'POST', body: '{}' })

    expect(asked).toEqual(['Bearer tvly-one', 'Bearer tvly-two'])
    expect((await keys.list()).find(({ label }) => label === 'one')?.outFor).toBe('spent')
  })

  it('opens for a test run a key of the service alone, and for any other run the user’s alone', async () => {
    const { pool } = await setUp()
    const users = {
      open: () =>
        Promise.resolve({
          key: 'their-own-key',
          found: () => Promise.resolve(),
          owner: { source: 'account' as const },
          named: (reason: string) => reason
        })
    }
    const runKeys = new RunKeys(users, pool, (name) => keyedFetch(pool, name, provider({}).send))

    for (const trigger of [RUN_TRIGGER.Scheduled, RUN_TRIGGER.Manual, RUN_TRIGGER.Preview]) {
      const opened = await runKeys.open({ userId: 'ann', trigger }, 'gemini')
      expect(opened?.key).toBe('their-own-key')
      expect(opened?.fetch).toBeUndefined()
    }
    const test = await runKeys.open({ userId: 'ann', trigger: RUN_TRIGGER.Test }, 'gemini')
    expect(test?.key).toBe(SERVICE_KEY_HELD)
    expect(test?.fetch).toBeDefined()
    expect(await runKeys.open({ userId: 'ann', trigger: RUN_TRIGGER.Test }, 'tavily')).toBeNull()
  })

  it('moves its records to the current key pair', async () => {
    const { store } = await setUp()
    const pool = new ServiceKeyPool(store, new FakeCipher('next'), clock, log)

    expect(await pool.rotate('next', 10)).toBe(2)
    expect([...store.keys.values()].map(({ keyId }) => keyId)).toEqual(['next', 'next'])
    expect(await pool.rotate('next', 10)).toBe(0)
  })

  it('goes to the next key when another request took the last room of the first', async () => {
    const { pool, store } = await setUp()
    const reserve = store.reserve.bind(store)
    store.reserve = (id, period, cap) => (id === 'key-1' ? Promise.resolve(false) : reserve(id, period, cap))

    expect((await pool.reserve('gemini', new Set()))?.id).toBe('key-2')
    store.reserve = () => Promise.resolve(false)
    expect(await pool.reserve('gemini', new Set())).toBeNull()
  })

  it('counts no tokens of an answer that names none, and takes a Tavily key that is unknown out', async () => {
    const { pool, keys } = await setUp()
    let body = 'not json'
    const ask = keyedFetch(pool, 'gemini', () => Promise.resolve(new Response(body, { status: 200 })))
    await ask(URL_OF, request)
    body = '{}'
    await ask(URL_OF, request)

    expect((await keys.list()).reduce((tokens, { usage }) => tokens + usage.inputTokens, 0)).toBe(0)

    await keys.add({ provider: 'tavily', label: 'one', key: 'tvly-one' })
    const statuses = [429, 401]
    const tavily = keyedFetch(pool, 'tavily', () => Promise.resolve(json(statuses.shift() ?? 200, {})))
    expect((await tavily('https://tavily.example/search', { body: '{}' })).status).toBe(429)
    expect((await tavily('https://tavily.example/search', { body: '{}' })).status).toBe(401)
    expect((await keys.list()).find(({ provider }) => provider === 'tavily')?.outFor).toBe('refused')
  })

  it('sends by fetch itself unless a way is given', async () => {
    const { pool } = await setUp()
    const real = globalThis.fetch
    const sent: string[] = []
    globalThis.fetch = (url) => {
      sent.push(url as string)
      return Promise.resolve(answered())
    }
    try {
      await keyedFetch(pool, 'gemini')(URL_OF, request)
    } finally {
      globalThis.fetch = real
    }

    expect(sent).toEqual([URL_OF])
  })

  it('is wired for the runner: a test run gets a keyed way to send, any other its user’s key', async () => {
    const providers = Reflect.getMetadata('providers', RunKeysModule) as {
      provide: symbol
      useFactory: (...args: unknown[]) => unknown
    }[]
    const factory = (token: symbol): ((...args: unknown[]) => unknown) =>
      providers.find(({ provide }) => provide === token)?.useFactory ?? (() => undefined)
    const pool = factory(SERVICE_KEY_POOL)({}, new FakeCipher(), clock, log)
    const runKeys = factory(RUN_KEYS)({ open: () => Promise.resolve(null) }, pool) as RunKeys

    expect(pool).toBeInstanceOf(ServiceKeyPool)
    expect(await runKeys.open({ userId: 'ann', trigger: RUN_TRIGGER.Manual }, 'gemini')).toBeNull()
    jest.spyOn(pool as ServiceKeyPool, 'hasRoom').mockResolvedValue(true)
    expect((await runKeys.open({ userId: 'ann', trigger: RUN_TRIGGER.Test }, 'gemini'))?.fetch).toBeDefined()
  })
})
