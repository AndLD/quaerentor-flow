import { RUN_TRIGGER, ServiceKeysExhausted, type Logger } from '@quaerentor/kernel'
import {
  ApiKeys,
  BotApiKeys,
  chooseKey,
  KEY_SOURCE,
  SERVICE_KEY_HELD,
  type ServiceKeySwitch,
  UserKeys
} from '../../../src/accounts/index.js'
import { RunKeys } from '../../../src/service-keys/application/run-keys.js'
import { ServiceKeyPool } from '../../../src/service-keys/application/service-key-pool.js'
import { ServiceKeys } from '../../../src/service-keys/application/service-keys.js'
import { capOfUse, KEY_USE } from '../../../src/service-keys/application/service-key.js'
import { keyedFetch, type KeyedRequests } from '../../../src/service-keys/index.js'
import { FakeCipher } from '../../support/fake-cipher.js'
import { keysAre } from '../../support/key-check.js'
import { MemoryBotKeys } from '../../support/memory-bot-keys.js'
import { MemoryKeys } from '../../support/memory-keys.js'
import { MemoryServiceKeys } from '../../support/memory-service-keys.js'
import { RecordingNotifier } from '../../support/notifications/memory-notifications.js'

const ANN = 'ann'
const NEWS = 'bot-news'
const ACCOUNT_KEY = 'account-key-of-ann-0000000000'
const OWN_KEY = 'own-key-of-the-news-bot-1111111'
const SERVICE_KEY = 'AIza-the-services-secret-key'
const URL_OF = 'https://gemini.example/v1beta/models/m:generateContent'
const NOW = new Date('2026-12-31T10:00:00Z')
const clock = { now: (): Date => NOW }
const log: Logger = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const request = { method: 'POST', headers: { 'x-goog-api-key': SERVICE_KEY_HELD }, body: '{}' }
const answered = (): Promise<Response> => Promise.resolve(new Response('{}', { status: 200 }))

/** Ann with her own keys of the account and of a bot saved, and the service with one key of the given cap. */
async function setUp(
  options: { on?: boolean; cap?: number; kept?: number } = {}
): Promise<{ users: UserKeys; runKeys: RunKeys; pool: ServiceKeyPool; store: MemoryServiceKeys; sent: string[] }> {
  const accounts = new MemoryKeys()
  const bots = new MemoryBotKeys(new Map([[NEWS, { userId: ANN, name: 'News' }]]))
  const notifier = new RecordingNotifier()
  await new ApiKeys(accounts, new FakeCipher(), keysAre(), clock, notifier).save(ANN, 'gemini', ACCOUNT_KEY)
  await new BotApiKeys(bots, new FakeCipher(), keysAre(), clock, notifier).save(ANN, NEWS, 'gemini', OWN_KEY)
  const store = new MemoryServiceKeys()
  await new ServiceKeys(store, new FakeCipher(), keysAre(), clock, () => 'key-1').add({
    provider: 'gemini',
    label: 'one',
    key: SERVICE_KEY,
    cap: options.cap ?? 10
  })
  const serviceSwitch: ServiceKeySwitch = { isOn: () => Promise.resolve(options.on ?? true) }
  const users = new UserKeys(accounts, new FakeCipher(), notifier, bots, serviceSwitch)
  const pool = new ServiceKeyPool(store, new FakeCipher(), clock, log, () => Promise.resolve(options.kept ?? 30))
  const sent: string[] = []
  const send: KeyedRequests = (_url, init) => {
    sent.push(new Headers(init.headers).get('x-goog-api-key') ?? '')
    return answered()
  }
  return {
    users,
    pool,
    store,
    sent,
    runKeys: new RunKeys(users, pool, (name, use) => keyedFetch(pool, name, send, use))
  }
}

describe("the service's keys as a source of a user's bots' keys (task 13.21)", () => {
  it('chooses the service first for a user on it, whatever else is saved, and the old order for everyone else', () => {
    expect(chooseKey({ bot: true, account: true, service: true })).toBe(KEY_SOURCE.Service)
    expect(chooseKey({ bot: false, account: false, service: true })).toBe(KEY_SOURCE.Service)
    expect(chooseKey({ bot: true, account: true, service: false })).toBe(KEY_SOURCE.Bot)
    expect(chooseKey({ bot: false, account: true })).toBe(KEY_SOURCE.Account)
    expect(chooseKey({ bot: false, account: false })).toBeNull()
  })

  it("opens no key of the user's for a user on the service's keys, and the keys stay saved", async () => {
    const { users } = await setUp()

    const opened = await users.open(ANN, 'gemini', NEWS)

    expect(opened?.owner).toEqual({ source: KEY_SOURCE.Service })
    expect(opened?.key).toBe(SERVICE_KEY_HELD)
    expect(JSON.stringify(opened)).not.toContain(ACCOUNT_KEY)
    expect(JSON.stringify(opened)).not.toContain(OWN_KEY)
    // What belongs to no bot is not sent with the service's key from here
    expect(await users.keyOf(ANN, 'gemini')).toBeNull()
    // Switched off, the keys they saved are theirs again, the bot's own first
    const off = await setUp({ on: false })
    expect((await off.users.open(ANN, 'gemini', NEWS))?.key).toBe(OWN_KEY)
    expect((await off.users.open(ANN, 'gemini'))?.key).toBe(ACCOUNT_KEY)
  })

  it("sends a user's runs with the service's key, counted as the bots' use, and never with theirs", async () => {
    const { runKeys, sent, store } = await setUp()

    for (const trigger of [RUN_TRIGGER.Scheduled, RUN_TRIGGER.Manual, RUN_TRIGGER.Preview]) {
      const opened = await runKeys.open({ userId: ANN, botId: NEWS, trigger }, 'gemini')
      expect(opened?.fetch).toBeDefined()
      await opened?.fetch?.(URL_OF, request)
    }

    expect(sent).toEqual([SERVICE_KEY, SERVICE_KEY, SERVICE_KEY])
    expect(await store.usageOf('key-1', '2026-12-31')).toMatchObject({ requests: 3, botRequests: 3 })
  })

  it('keeps the part of the cap for the test runs: the bots stop there, a test run goes on to the cap', async () => {
    const { runKeys, sent, store } = await setUp({ cap: 10, kept: 30 })
    const bots = await runKeys.open({ userId: ANN, botId: NEWS, trigger: RUN_TRIGGER.Scheduled }, 'gemini')

    for (let count = 0; count < 7; count++) await bots?.fetch?.(URL_OF, request)
    await expect(bots?.fetch?.(URL_OF, request)).rejects.toThrow(ServiceKeysExhausted)
    const test = await runKeys.open({ userId: ANN, trigger: RUN_TRIGGER.Test }, 'gemini')
    for (let count = 0; count < 3; count++) await test?.fetch?.(URL_OF, request)
    await expect(test?.fetch?.(URL_OF, request)).rejects.toThrow(ServiceKeysExhausted)

    expect(sent).toHaveLength(10)
    expect(await store.usageOf('key-1', '2026-12-31')).toMatchObject({ requests: 10, botRequests: 7 })
  })

  it("fails with no key left, and never goes on with the user's own keys", async () => {
    const { runKeys, sent } = await setUp({ cap: 1, kept: 100 })
    const opened = await runKeys.open({ userId: ANN, botId: NEWS, trigger: RUN_TRIGGER.Scheduled }, 'gemini')

    await expect(opened?.fetch?.(URL_OF, request)).rejects.toThrow(ServiceKeysExhausted)

    expect(opened).not.toBeNull()
    expect(sent).toEqual([])
  })

  it('takes the next key of the service when one is spent', async () => {
    const { pool, store } = await setUp({ cap: 5, kept: 0 })
    await new ServiceKeys(store, new FakeCipher(), keysAre(), clock, () => 'key-2').add({
      provider: 'gemini',
      label: 'two',
      key: 'AIza-the-second-secret',
      cap: 4
    })
    const sent: string[] = []
    const spent = (key: string): Response =>
      new Response(JSON.stringify({ error: { details: [{ violations: [{ quotaId: 'RequestsPerDay' }] }] } }), {
        status: key === SERVICE_KEY ? 429 : 200
      })
    const ask = keyedFetch(
      pool,
      'gemini',
      (_url, init) => {
        const key = new Headers(init.headers).get('x-goog-api-key') ?? ''
        sent.push(key)
        return Promise.resolve(spent(key))
      },
      KEY_USE.Bots
    )

    const response = await ask(URL_OF, request)

    expect(response.status).toBe(200)
    expect(sent).toEqual([SERVICE_KEY, 'AIza-the-second-secret'])
  })

  it('counts the part kept for the tests as a share of every cap, rounded up, from nothing to all', () => {
    expect(capOfUse(400, KEY_USE.Test, 30)).toBe(400)
    expect(capOfUse(400, KEY_USE.Bots, 30)).toBe(280)
    expect(capOfUse(900, KEY_USE.Bots, 30)).toBe(630)
    expect(capOfUse(3, KEY_USE.Bots, 30)).toBe(2)
    expect(capOfUse(10, KEY_USE.Bots, 0)).toBe(10)
    expect(capOfUse(10, KEY_USE.Bots, 100)).toBe(0)
    expect(capOfUse(10, KEY_USE.Bots, 250)).toBe(0)
  })

  it('shows nothing of the service’s key in what a run is given, nor in the answer it gets back', async () => {
    const { pool, runKeys } = await setUp()
    const ask = keyedFetch(
      pool,
      'gemini',
      () => Promise.resolve(new Response(`quota of ${SERVICE_KEY} is used`, { status: 400 })),
      KEY_USE.Bots
    )
    const opened = await runKeys.open({ userId: ANN, botId: NEWS, trigger: RUN_TRIGGER.Scheduled }, 'gemini')

    const response = await ask(URL_OF, request)

    expect(JSON.stringify({ ...opened, fetch: undefined })).not.toContain(SERVICE_KEY)
    expect(await response.text()).not.toContain(SERVICE_KEY)
  })
})
