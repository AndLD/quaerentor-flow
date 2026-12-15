import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { SecretRefused } from '@quaerentor/kernel'
import { ApiKeys, UserKeys } from '../../src/accounts/index.js'
import { ApiKeysController } from '../../src/accounts/interfaces/api-keys.controller.js'
import { BotSecrets, Bots, DestinationTokens, RequestSecrets } from '../../src/bots/index.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { MemoryBots } from '../support/memory-bots.js'
import { TelegramTokenCheck } from '../../src/bots/infrastructure/telegram-token-check.js'
import { BotsController } from '../../src/bots/interfaces/bots.controller.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { MemoryTokens } from '../support/memory-tokens.js'
import { MemoryKeys } from '../support/memory-keys.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { MemoryRequestSecrets } from '../support/memory-request-secrets.js'
import { largeLimits } from '../support/plans/no-limits.js'

const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  access: 'active' as const,
  googleOff: false,
  eraseAt: null,
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => at }

/** One bot of Ann's, with the owner's configuration (its destination is `main`). */
const oneBot = new MemoryBots()
void oneBot.create(
  {
    id: BOT_ID,
    userId: ANN.id,
    name: 'News',
    state: 'active',
    runnerGroup: 'default',
    version: 1,
    configuration: ownerConfiguration,
    tokens: [],
    createdAt: at,
    updatedAt: at
  },
  10
)

const telegram = (accepts: boolean): { isAccepted: () => Promise<boolean> } => ({
  isAccepted: () => Promise.resolve(accepts)
})

describe("a destination's token", () => {
  const bots = new Bots(oneBot, new BotSchedules(new InMemoryJobQueue()), clock, () => BOT_ID, largeLimits())

  it('is checked, kept encrypted with its hint and its key id, and opened by the runner at its place only', async () => {
    const store = new MemoryTokens()
    const tokens = new DestinationTokens(bots, store, new FakeCipher('2026-12'), telegram(true), clock)

    expect(await tokens.save(ANN, BOT_ID, 'main', TOKEN)).toEqual({
      ok: true,
      value: { destinationId: 'main', hint: '…Dsaw', updatedAt: at }
    })
    const stored = store.tokens.get(`${BOT_ID}/main`)
    expect(stored).toMatchObject({ hint: '…Dsaw', keyId: '2026-12', at })
    expect(stored?.record).not.toContain(TOKEN)
    const secrets = new BotSecrets(store, new MemoryRequestSecrets(), new FakeCipher('2026-12'))
    expect(await secrets.tokenOf(BOT_ID, 'main')).toBe(TOKEN)
    expect(await secrets.tokenOf(BOT_ID, 'other')).toBeNull()
    // A record copied to another destination's row does not open there
    await store.save({
      botId: BOT_ID,
      destinationId: 'copied',
      record: String(stored?.record),
      hint: '',
      keyId: '2026-12',
      at
    })
    await expect(secrets.tokenOf(BOT_ID, 'copied')).rejects.toThrow(SecretRefused)
  })

  it('is refused for a destination the bot lacks, by Telegram, and when no key pair is configured', async () => {
    const store = new MemoryTokens()

    expect(
      await new DestinationTokens(bots, store, new FakeCipher(), telegram(true), clock).save(
        ANN,
        BOT_ID,
        'other',
        TOKEN
      )
    ).toEqual({
      ok: false,
      error: 'not-found'
    })
    expect(
      await new DestinationTokens(bots, store, new FakeCipher(), telegram(true), clock).save(
        { ...ANN, id: 'bob' },
        BOT_ID,
        'main',
        TOKEN
      )
    ).toEqual({ ok: false, error: 'not-found' })
    expect(
      await new DestinationTokens(bots, store, new FakeCipher(), telegram(false), clock).save(
        ANN,
        BOT_ID,
        'main',
        TOKEN
      )
    ).toEqual({
      ok: false,
      error: 'refused'
    })
    expect(
      await new DestinationTokens(bots, store, null, telegram(true), clock).save(ANN, BOT_ID, 'main', TOKEN)
    ).toEqual({
      ok: false,
      error: 'not-configured'
    })
    expect(store.tokens.size).toBe(0)
  })

  it("is deleted by its bot's user only", async () => {
    const store = new MemoryTokens()
    const tokens = new DestinationTokens(bots, store, new FakeCipher(), telegram(true), clock)
    await tokens.save(ANN, BOT_ID, 'main', TOKEN)

    expect(await tokens.delete({ ...ANN, id: 'bob' }, BOT_ID, 'main')).toEqual({ ok: false, error: 'not-found' })
    expect(await tokens.delete(ANN, BOT_ID, 'main')).toEqual({ ok: true, value: true })
    expect(await tokens.delete(ANN, BOT_ID, 'main')).toEqual({ ok: false, error: 'not-found' })
  })

  it('moves to the current key pair by a rotation, which an older record of a later save does not undo', async () => {
    const store = new MemoryTokens()
    await new DestinationTokens(bots, store, new FakeCipher('old'), telegram(true), clock).save(
      ANN,
      BOT_ID,
      'main',
      TOKEN
    )
    const secrets = new BotSecrets(store, new MemoryRequestSecrets(), new FakeCipher('new'))

    expect(await secrets.rotate('new', 10)).toBe(1)
    expect(store.tokens.get(`${BOT_ID}/main`)?.keyId).toBe('new')
    expect(await secrets.tokenOf(BOT_ID, 'main')).toBe(TOKEN)
    expect(await secrets.rotate('new', 10)).toBe(0)
  })

  it('answers the routes by their errors', async () => {
    const store = new MemoryTokens()
    const controller = (accepts: boolean, cipher: FakeCipher | null): BotsController =>
      new BotsController(bots, new DestinationTokens(bots, store, cipher, telegram(accepts), clock))

    expect(await controller(true, new FakeCipher()).setToken(ANN, BOT_ID, 'main', { token: TOKEN })).toEqual({
      destinationId: 'main',
      hint: '…Dsaw',
      updatedAt: at.toISOString()
    })
    expect((await controller(true, null).read(ANN, BOT_ID)).tokens).toEqual([])
    await expect(
      controller(false, new FakeCipher()).setToken(ANN, BOT_ID, 'main', { token: TOKEN })
    ).rejects.toMatchObject({ status: 422 })
    await expect(controller(true, null).setToken(ANN, BOT_ID, 'main', { token: TOKEN })).rejects.toMatchObject({
      status: 503
    })
    await expect(controller(true, null).setToken(ANN, BOT_ID, 'other', { token: TOKEN })).rejects.toMatchObject({
      status: 503
    })
    await expect(
      controller(true, new FakeCipher()).setToken(ANN, BOT_ID, 'other', { token: TOKEN })
    ).rejects.toMatchObject({ status: 404 })
    expect(await controller(true, null).deleteToken(ANN, BOT_ID, 'main')).toEqual({ deleted: true })
    await expect(controller(true, null).deleteToken(ANN, BOT_ID, 'main')).rejects.toMatchObject({ status: 404 })
  })
})

describe("a user's keys", () => {
  const KEY = `tvly-${'k'.repeat(32)}`

  it('are kept encrypted, listed by their hints, opened by the runner, and rotated', async () => {
    const store = new MemoryKeys()
    const keys = new ApiKeys(store, new FakeCipher('old'), clock)

    expect(await keys.save(ANN.id, 'tavily', KEY)).toEqual({ provider: 'tavily', hint: '…kkkk', updatedAt: at })
    expect(await keys.list(ANN.id)).toEqual([{ provider: 'tavily', hint: '…kkkk', updatedAt: at }])
    expect(store.keys.get(`${ANN.id}/tavily`)?.record).not.toContain(KEY)
    const runner = new UserKeys(store, new FakeCipher('new'))
    expect(await runner.keyOf(ANN.id, 'tavily')).toBe(KEY)
    expect(await runner.keyOf(ANN.id, 'gemini')).toBeNull()
    expect(await runner.rotate('new', 5)).toBe(1)
    expect(store.keys.get(`${ANN.id}/tavily`)?.keyId).toBe('new')
    expect(await runner.keyOf(ANN.id, 'tavily')).toBe(KEY)
    expect(await keys.delete(ANN.id, 'tavily')).toBe(true)
    expect(await new ApiKeys(store, null, clock).save(ANN.id, 'gemini', KEY)).toBeNull()
  })

  it('answer their routes, and refuse a provider the service does not know', async () => {
    const controller = new ApiKeysController(new ApiKeys(new MemoryKeys(), new FakeCipher(), clock))

    expect(await controller.save(ANN, 'gemini', { key: KEY })).toEqual({
      provider: 'gemini',
      hint: '…kkkk',
      updatedAt: at.toISOString()
    })
    expect(await controller.list(ANN)).toEqual({
      keys: [{ provider: 'gemini', hint: '…kkkk', updatedAt: at.toISOString() }]
    })
    expect(() => controller.save(ANN, 'openai', { key: KEY })).toThrow('No such provider')
    expect(await controller.delete(ANN, 'gemini')).toEqual({ deleted: true })
    await expect(controller.delete(ANN, 'gemini')).rejects.toMatchObject({ status: 404 })
    await expect(
      new ApiKeysController(new ApiKeys(new MemoryKeys(), null, clock)).save(ANN, 'gemini', { key: KEY })
    ).rejects.toMatchObject({ status: 503 })
  })
})

describe("Telegram's check of a token", () => {
  let server: Server
  let url: string
  const answers: Record<string, [number, unknown]> = {
    good: [200, { ok: true, result: { is_bot: true, username: 'news_bot' } }],
    wrong: [401, { ok: false, error_code: 401, description: 'Unauthorized' }],
    malformed: [404, { ok: false, error_code: 404, description: 'Not Found' }],
    down: [502, { ok: false }]
  }

  beforeAll(async () => {
    server = createServer((request, response) => {
      const [status, body] = answers[String(/^\/bot([^/]+)\/getMe$/.exec(request.url ?? '')?.[1])] ?? [500, {}]
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    })
    await new Promise<void>((resolve) => server.listen(0, resolve))
    url = `http://localhost:${String((server.address() as AddressInfo).port)}`
  })

  afterAll(() => {
    server.close()
  })

  it("accepts a bot's token, refuses a wrong or malformed one, and fails when Telegram fails, without naming the token", async () => {
    const check = new TelegramTokenCheck(url)

    expect(await check.isAccepted('good')).toBe(true)
    expect(await check.isAccepted('wrong')).toBe(false)
    expect(await check.isAccepted('malformed')).toBe(false)
    await expect(check.isAccepted('down')).rejects.toThrow('Telegram answered 502')
  })
})

describe("a secret header of a fixed item's data request", () => {
  const KEYED_BOT = '00000000-0000-4000-8000-0000000000b2'
  const KEY = 'user-key-of-the-api-1234'
  const keyed = new MemoryBots()
  void keyed.create(
    {
      id: KEYED_BOT,
      userId: ANN.id,
      name: 'Keyed',
      state: 'active',
      runnerGroup: 'default',
      version: 1,
      configuration: {
        ...ownerConfiguration,
        topics: ownerConfiguration.topics.map((topic) => ({
          ...topic,
          fixedItems: topic.fixedItems.map((item) =>
            item.kind === 'api'
              ? { ...item, requests: item.requests.map((request) => ({ ...request, secretHeaders: ['X-Key'] })) }
              : item
          )
        }))
      },
      tokens: [],
      createdAt: at,
      updatedAt: at
    },
    10
  )
  const bots = new Bots(keyed, new BotSchedules(new InMemoryJobQueue()), clock, () => KEYED_BOT, largeLimits())
  const target = { itemId: 'nbu-rates', requestId: 'usd', header: 'x-key' }

  it('is kept encrypted at its place with its hint, and opened by the runner there only', async () => {
    const store = new MemoryRequestSecrets()
    const secrets = new RequestSecrets(bots, store, new FakeCipher('2026-12'), clock)

    expect(await secrets.save(ANN, KEYED_BOT, target, KEY)).toEqual({
      ok: true,
      value: { name: 'nbu-rates/usd/x-key', hint: '…1234', updatedAt: at }
    })
    expect(store.secrets.get(`${KEYED_BOT}/nbu-rates/usd/x-key`)?.record).not.toContain(KEY)
    const runner = new BotSecrets(new MemoryTokens(), store, new FakeCipher('2026-12'))
    expect(await runner.headerOf(KEYED_BOT, 'nbu-rates', 'usd', 'X-Key')).toBe(KEY)
    expect(await runner.headerOf(KEYED_BOT, 'nbu-rates', 'eur', 'X-Key')).toBeNull()
    const copied = store.secrets.get(`${KEYED_BOT}/nbu-rates/usd/x-key`)
    if (copied !== undefined) await store.save({ ...copied, name: 'nbu-rates/eur/x-key' })
    await expect(runner.headerOf(KEYED_BOT, 'nbu-rates', 'eur', 'x-key')).rejects.toBeInstanceOf(SecretRefused)
  })

  it('is refused for a header the request does not name as secret, another bot, or an API with no key pair', async () => {
    const secrets = new RequestSecrets(bots, new MemoryRequestSecrets(), new FakeCipher(), clock)
    expect(await secrets.save(ANN, KEYED_BOT, { ...target, header: 'accept' }, KEY)).toEqual({
      ok: false,
      error: 'not-found'
    })
    expect(await secrets.save(ANN, KEYED_BOT, { ...target, itemId: 'none' }, KEY)).toEqual({
      ok: false,
      error: 'not-found'
    })
    expect(await secrets.save(ANN, BOT_ID, target, KEY)).toEqual({ ok: false, error: 'not-found' })
    expect(
      await new RequestSecrets(bots, new MemoryRequestSecrets(), null, clock).save(ANN, KEYED_BOT, target, KEY)
    ).toEqual({ ok: false, error: 'not-configured' })
  })

  it('moves to the current key pair by a rotation, after the tokens', async () => {
    const tokens = new MemoryTokens()
    await new DestinationTokens(bots, tokens, new FakeCipher('old'), telegram(true), clock).save(
      ANN,
      KEYED_BOT,
      'main',
      TOKEN
    )
    const store = new MemoryRequestSecrets()
    await new RequestSecrets(bots, store, new FakeCipher('old'), clock).save(ANN, KEYED_BOT, target, KEY)
    const runner = new BotSecrets(tokens, store, new FakeCipher('new'))

    expect(await runner.rotate('new', 10)).toBe(1)
    expect(await runner.rotate('new', 10)).toBe(1)
    expect(store.secrets.get(`${KEYED_BOT}/nbu-rates/usd/x-key`)?.keyId).toBe('new')
    expect(await runner.headerOf(KEYED_BOT, 'nbu-rates', 'usd', 'x-key')).toBe(KEY)
    expect(await runner.rotate('new', 10)).toBe(0)
  })
})
