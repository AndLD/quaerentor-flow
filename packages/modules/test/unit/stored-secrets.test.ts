import { MemoryBotKeys } from '../support/memory-bot-keys.js'
import type { ApiKeyState } from '@quaerentor/contracts'
import { NO_COPIES } from '../support/no-copies.js'
import { NO_IMAGES } from '../support/no-images.js'
import { jest } from '@jest/globals'
import type { ApiKeyVerdict } from '../../src/accounts/index.js'
import { keysAre } from '../support/key-check.js'
import { DIGEST_CHANNEL, type Destination, NETWORK } from '@quaerentor/contracts'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { SecretRefused, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { ApiKeys, UserKeys } from '../../src/accounts/index.js'
import { ApiKeysController } from '../../src/accounts/interfaces/api-keys.controller.js'
import {
  BotSecrets,
  Bots,
  CHANNEL_REFUSAL,
  type ChannelCheck,
  type ChannelRefusal,
  DestinationTokens,
  RequestSecrets
} from '../../src/bots/index.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { MemoryBots } from '../support/memory-bots.js'
import { TelegramChannelCheck } from '../../src/bots/infrastructure/telegram-channel-check.js'
import { BotsController } from '../../src/bots/interfaces/bots.controller.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { MemoryTokens } from '../support/memory-tokens.js'
import { MemoryKeys } from '../support/memory-keys.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { MemoryRequestSecrets } from '../support/memory-request-secrets.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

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
  onboardingDone: false,
  tourDone: false,
  eraseAt: null,
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => at }

/** A bot of Ann's with the owner's configuration (its destination is `main`). */
const botOfOwner = (id: string): Parameters<MemoryBots['create']>[0] => ({
  id,
  userId: ANN.id,
  name: 'News',
  state: 'active',
  runnerGroup: 'default',
  version: 1,
  configuration: ownerConfiguration,
  tokens: [],
  createdAt: at,
  updatedAt: at
})

const [MAIN] = ownerConfiguration.destinations as [Destination]
const SECOND: Destination = { ...MAIN, id: 'second', channel: '@second_news' }

const oneBot = new MemoryBots()
void oneBot.create(botOfOwner(BOT_ID), 10)

const telegram = (refusal: ChannelRefusal | null = null): ChannelCheck => ({
  refusalOf: () => Promise.resolve(refusal)
})

describe("a destination's token", () => {
  const bots = new Bots(oneBot, new BotSchedules(new InMemoryJobQueue()), clock, () => BOT_ID, largeLimits())

  it('is checked, kept encrypted with its hint and its key id, and opened by the runner at its place only', async () => {
    const store = new MemoryTokens()
    const tokens = new DestinationTokens(bots, store, new FakeCipher('2026-12'), telegram(), clock)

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

  it('is refused for the digest, which the service’s bot sends and which has no token of its own', async () => {
    const digest: Destination = { ...MAIN, id: 'digest', network: NETWORK.Digest, channel: DIGEST_CHANNEL }
    const memory = new MemoryBots()
    await memory.create(
      { ...botOfOwner(BOT_ID), configuration: { ...ownerConfiguration, destinations: [MAIN, digest] } },
      10
    )
    const one = new Bots(memory, new BotSchedules(new InMemoryJobQueue()), clock, () => BOT_ID, largeLimits())

    expect(
      await new DestinationTokens(one, new MemoryTokens(), new FakeCipher(), telegram(), clock).save(
        ANN,
        BOT_ID,
        'digest',
        TOKEN
      )
    ).toEqual({
      ok: false,
      error: 'not-found'
    })
  })

  it('is refused for a destination the bot lacks, by Telegram, and when no key pair is configured', async () => {
    const store = new MemoryTokens()

    expect(
      await new DestinationTokens(bots, store, new FakeCipher(), telegram(), clock).save(ANN, BOT_ID, 'other', TOKEN)
    ).toEqual({
      ok: false,
      error: 'not-found'
    })
    expect(
      await new DestinationTokens(bots, store, new FakeCipher(), telegram(), clock).save(
        { ...ANN, id: 'bob' },
        BOT_ID,
        'main',
        TOKEN
      )
    ).toEqual({ ok: false, error: 'not-found' })
    expect(
      await new DestinationTokens(bots, store, new FakeCipher(), telegram(CHANNEL_REFUSAL.Token), clock).save(
        ANN,
        BOT_ID,
        'main',
        TOKEN
      )
    ).toEqual({
      ok: false,
      error: 'refused'
    })
    expect(await new DestinationTokens(bots, store, null, telegram(), clock).save(ANN, BOT_ID, 'main', TOKEN)).toEqual({
      ok: false,
      error: 'not-configured'
    })
    expect(store.tokens.size).toBe(0)
  })

  it("is deleted by its bot's user only", async () => {
    const store = new MemoryTokens()
    const tokens = new DestinationTokens(bots, store, new FakeCipher(), telegram(), clock)
    await tokens.save(ANN, BOT_ID, 'main', TOKEN)

    expect(await tokens.delete({ ...ANN, id: 'bob' }, BOT_ID, 'main')).toEqual({ ok: false, error: 'not-found' })
    expect(await tokens.delete(ANN, BOT_ID, 'main')).toEqual({ ok: true, value: true })
    expect(await tokens.delete(ANN, BOT_ID, 'main')).toEqual({ ok: false, error: 'not-found' })
  })

  it('adds a channel with its token as a new version, once the token serves it', async () => {
    const own = new MemoryBots()
    await own.create(botOfOwner(BOT_ID), 10)
    const bots = new Bots(own, new BotSchedules(new InMemoryJobQueue()), clock, () => BOT_ID, largeLimits())
    const store = new MemoryTokens()
    const tokens = new DestinationTokens(bots, store, new FakeCipher(), telegram(), clock)
    const version = 1
    const request = { version, token: TOKEN, destination: SECOND }

    const added = await tokens.connect(ANN, BOT_ID, request)

    expect(added).toMatchObject({ ok: true, value: { version: 2, tokens: [{ destinationId: 'second' }] } })
    expect((await own.find(ANN.id, BOT_ID))?.configuration.destinations.map(({ id }) => id)).toEqual(['main', 'second'])
    expect(store.tokens.get(`${BOT_ID}/second`)?.record).not.toContain(TOKEN)
    expect(await tokens.connect(ANN, BOT_ID, request)).toEqual({ ok: false, error: 'stale-version' })
    expect(await tokens.connect(ANN, BOT_ID, { ...request, version: 2 })).toEqual({
      ok: false,
      error: 'invalid-destination'
    })
    expect(await tokens.connect({ ...ANN, id: 'bob' }, BOT_ID, request)).toEqual({ ok: false, error: 'not-found' })
  })

  it('adds no channel that the token does not serve, or with no key pair', async () => {
    const own = new MemoryBots()
    await own.create(botOfOwner(BOT_ID), 10)
    const bots = new Bots(own, new BotSchedules(new InMemoryJobQueue()), clock, () => BOT_ID, largeLimits())
    const store = new MemoryTokens()
    const request = { version: 1, token: TOKEN, destination: SECOND }

    expect(
      await new DestinationTokens(
        bots,
        store,
        new FakeCipher(),
        telegram(CHANNEL_REFUSAL.NoDeleteRight),
        clock
      ).connect(ANN, BOT_ID, request)
    ).toEqual({ ok: false, error: 'channel-no-delete-right' })
    expect(await new DestinationTokens(bots, store, null, telegram(), clock).connect(ANN, BOT_ID, request)).toEqual({
      ok: false,
      error: 'not-configured'
    })
    expect((await own.find(ANN.id, BOT_ID))?.version).toBe(1)
    expect(store.tokens.size).toBe(0)
  })

  it('answers the routes of the secret headers, which show a hint only', async () => {
    const own = new MemoryBots()
    await own.create(botOfOwner(BOT_ID), 10)
    const bots = new Bots(own, new BotSchedules(new InMemoryJobQueue()), clock, () => BOT_ID, largeLimits())
    const controller = (cipher: FakeCipher | null): BotsController =>
      new BotsController(
        bots,
        new DestinationTokens(bots, new MemoryTokens(), cipher, telegram(null), clock),
        new RequestSecrets(bots, new MemoryRequestSecrets(), cipher, clock),
        NO_COPIES,
        NO_IMAGES
      )
    const target = { itemId: 'none', requestId: 'usd', header: 'X-Key', value: 'a-key' }
    const nobody = { ...ANN, id: 'nobody' }

    expect(await controller(new FakeCipher()).listRequestSecrets(ANN, BOT_ID)).toEqual({ secrets: [] })
    await expect(controller(new FakeCipher()).listRequestSecrets(nobody, BOT_ID)).rejects.toMatchObject({
      status: 404
    })
    await expect(controller(new FakeCipher()).setRequestSecret(ANN, BOT_ID, target)).rejects.toMatchObject({
      status: 404
    })
    await expect(controller(null).setRequestSecret(ANN, BOT_ID, target)).rejects.toMatchObject({ status: 503 })
  })

  it('answers the route that adds a channel by its errors', async () => {
    const own = new MemoryBots()
    await own.create(botOfOwner(BOT_ID), 10)
    const bots = new Bots(own, new BotSchedules(new InMemoryJobQueue()), clock, () => BOT_ID, largeLimits())
    const controller = (refusal: ChannelRefusal | null = null): BotsController =>
      new BotsController(
        bots,
        new DestinationTokens(bots, new MemoryTokens(), new FakeCipher(), telegram(refusal), clock),
        new RequestSecrets(bots, new MemoryRequestSecrets(), null, { now: () => new Date(0) }),
        NO_COPIES,
        NO_IMAGES
      )
    const body = { version: 1, token: TOKEN, destination: SECOND }

    await expect(controller(CHANNEL_REFUSAL.NotAdmin).addDestination(ANN, BOT_ID, body)).rejects.toMatchObject({
      status: 422
    })
    await expect(controller().addDestination(ANN, BOT_ID, { ...body, version: 9 })).rejects.toMatchObject({
      status: 409
    })
    await expect(controller().addDestination(ANN, BOT_ID, { ...body, destination: MAIN })).rejects.toMatchObject({
      status: 400,
      response: { code: 'validation_failed' }
    })
    expect((await controller().addDestination(ANN, BOT_ID, body)).version).toBe(2)
  })

  it('moves to the current key pair by a rotation, which an older record of a later save does not undo', async () => {
    const store = new MemoryTokens()
    await new DestinationTokens(bots, store, new FakeCipher('old'), telegram(), clock).save(ANN, BOT_ID, 'main', TOKEN)
    const secrets = new BotSecrets(store, new MemoryRequestSecrets(), new FakeCipher('new'))

    expect(await secrets.rotate('new', 10)).toBe(1)
    expect(store.tokens.get(`${BOT_ID}/main`)?.keyId).toBe('new')
    expect(await secrets.tokenOf(BOT_ID, 'main')).toBe(TOKEN)
    expect(await secrets.rotate('new', 10)).toBe(0)
  })

  it('answers the routes by their errors', async () => {
    const store = new MemoryTokens()
    const controller = (accepts: boolean, cipher: FakeCipher | null): BotsController =>
      new BotsController(
        bots,
        new DestinationTokens(bots, store, cipher, telegram(accepts ? null : CHANNEL_REFUSAL.Token), clock),
        new RequestSecrets(bots, new MemoryRequestSecrets(), null, { now: () => new Date(0) }),
        NO_COPIES,
        NO_IMAGES
      )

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

  it('names what a channel refuses a token for', async () => {
    const answer = async (refusal: ChannelRefusal): Promise<unknown> =>
      await new BotsController(
        bots,
        new DestinationTokens(bots, new MemoryTokens(), new FakeCipher(), telegram(refusal), clock),
        new RequestSecrets(bots, new MemoryRequestSecrets(), null, { now: () => new Date(0) }),
        NO_COPIES,
        NO_IMAGES
      ).setToken(ANN, BOT_ID, 'main', { token: TOKEN })

    for (const [refusal, status, code] of [
      [CHANNEL_REFUSAL.NotFound, 422, 'channel_not_found'],
      [CHANNEL_REFUSAL.NotAdmin, 422, 'channel_not_admin'],
      [CHANNEL_REFUSAL.NoPostRight, 422, 'channel_no_post_right'],
      [CHANNEL_REFUSAL.NoDeleteRight, 422, 'channel_no_delete_right'],
      [CHANNEL_REFUSAL.NotForum, 422, 'channel_not_forum'],
      [CHANNEL_REFUSAL.TopicUnavailable, 422, 'channel_topic_unavailable'],
      [CHANNEL_REFUSAL.Unavailable, 503, 'telegram_unavailable']
    ] as const) {
      await expect(answer(refusal)).rejects.toMatchObject({ status, response: { code } })
    }
  })
})

describe("a user's keys", () => {
  const KEY = `tvly-${'k'.repeat(32)}`

  it('are kept encrypted, listed by their hints, opened by the runner, and rotated', async () => {
    const store = new MemoryKeys()
    const keys = new ApiKeys(store, new FakeCipher('old'), keysAre(), clock, new RecordingNotifier())

    const status = { provider: 'tavily', hint: '…kkkk', state: 'valid', updatedAt: at }
    expect(await keys.save(ANN.id, 'tavily', KEY)).toEqual({ ok: true, value: status })
    expect(await keys.list(ANN.id)).toEqual([status])
    expect(store.keys.get(`${ANN.id}/tavily`)?.record).not.toContain(KEY)
    const runner = new UserKeys(store, new FakeCipher('new'), new RecordingNotifier(), new MemoryBotKeys())
    expect(await runner.keyOf(ANN.id, 'tavily')).toBe(KEY)
    expect(await runner.keyOf(ANN.id, 'gemini')).toBeNull()
    expect(await runner.rotate('new', 5)).toBe(1)
    expect(store.keys.get(`${ANN.id}/tavily`)?.keyId).toBe('new')
    expect(await runner.keyOf(ANN.id, 'tavily')).toBe(KEY)
    expect(await keys.delete(ANN.id, 'tavily')).toBe(true)
    expect(
      await new ApiKeys(store, null, keysAre(), clock, new RecordingNotifier()).save(ANN.id, 'gemini', KEY)
    ).toEqual({
      ok: false,
      error: 'not-configured'
    })
  })

  it('are kept by what their provider says of them: a used-up one is kept, a refused or unchecked one is not', async () => {
    const store = new MemoryKeys()
    const keysOf = (verdict: ApiKeyVerdict): ApiKeys =>
      new ApiKeys(store, new FakeCipher(), keysAre(verdict), clock, new RecordingNotifier())

    expect(await keysOf('refused').save(ANN.id, 'gemini', KEY)).toEqual({ ok: false, error: 'refused' })
    expect(await keysOf('unavailable').save(ANN.id, 'gemini', KEY)).toEqual({ ok: false, error: 'unavailable' })
    expect(store.keys.size).toBe(0)
    expect(await keysOf('quota_used_up').save(ANN.id, 'gemini', KEY)).toMatchObject({
      value: { state: 'quota_used_up' }
    })
  })

  it('tell once that a key fails, until a run finds it well again or the key is replaced or deleted', async () => {
    const store = new MemoryKeys()
    const notifier = new RecordingNotifier()
    const keys = new ApiKeys(store, new FakeCipher(), keysAre(), clock, notifier)
    await keys.save(ANN.id, 'gemini', KEY)
    const failing = (): number => notifier.told.filter(({ kind }) => kind === NOTIFICATION_KIND.ApiKeyFailing).length
    const run = async (state: ApiKeyState): Promise<void> =>
      (await new UserKeys(store, new FakeCipher(), notifier, new MemoryBotKeys()).open(ANN.id, 'gemini'))?.found(state)

    await run('quota_used_up')
    await run('quota_used_up')
    await run('invalid')
    expect(failing()).toBe(1)
    expect(notifier.told.at(-1)?.params).toEqual({ service: 'Gemini', state: 'quota_used_up' })

    await run('valid')
    await run('invalid')
    expect(failing()).toBe(2)

    await keys.save(ANN.id, 'gemini', KEY)
    await run('invalid')
    expect(failing()).toBe(3)

    await keys.delete(ANN.id, 'gemini')
    expect(notifier.ongoing.size).toBe(0)
  })

  it('keep what a run finds of them, once a change, and not over a key saved meanwhile', async () => {
    const store = new MemoryKeys()
    await new ApiKeys(store, new FakeCipher(), keysAre(), clock, new RecordingNotifier()).save(ANN.id, 'gemini', KEY)
    const runner = new UserKeys(store, new FakeCipher(), new RecordingNotifier(), new MemoryBotKeys())
    const opened = await runner.open(ANN.id, 'gemini')
    const written = jest.spyOn(store, 'setState')

    await opened?.found('invalid')
    await opened?.found('invalid')

    expect(written).toHaveBeenCalledTimes(1)
    expect(store.keys.get(`${ANN.id}/gemini`)?.state).toBe('invalid')
    await new ApiKeys(store, new FakeCipher(), keysAre(), clock, new RecordingNotifier()).save(
      ANN.id,
      'gemini',
      `${KEY}-new`
    )
    await opened?.found('quota_used_up')
    expect(store.keys.get(`${ANN.id}/gemini`)?.state).toBe('valid')
    expect(await runner.open(ANN.id, 'tavily')).toBeNull()
  })

  it('answer their routes, and refuse a provider the service does not know', async () => {
    const controller = new ApiKeysController(
      new ApiKeys(new MemoryKeys(), new FakeCipher(), keysAre(), clock, new RecordingNotifier())
    )

    const status = { provider: 'gemini', hint: '…kkkk', state: 'valid', updatedAt: at.toISOString() }
    expect(await controller.save(ANN, 'gemini', { key: KEY })).toEqual(status)
    expect(await controller.list(ANN)).toEqual({ keys: [status], serviceKeys: false })
    for (const [verdict, expected] of [
      ['refused', { status: 422 }],
      ['unavailable', { status: 503, response: { code: 'provider_unavailable' } }]
    ] as const) {
      const refusing = new ApiKeysController(
        new ApiKeys(new MemoryKeys(), new FakeCipher(), keysAre(verdict), clock, new RecordingNotifier())
      )
      await expect(refusing.save(ANN, 'gemini', { key: KEY })).rejects.toMatchObject(expected)
    }
    expect(() => controller.save(ANN, 'openai', { key: KEY })).toThrow('No such provider')
    expect(await controller.delete(ANN, 'gemini')).toEqual({ deleted: true })
    await expect(controller.delete(ANN, 'gemini')).rejects.toMatchObject({ status: 404 })
    await expect(
      new ApiKeysController(new ApiKeys(new MemoryKeys(), null, keysAre(), clock, new RecordingNotifier())).save(
        ANN,
        'gemini',
        { key: KEY }
      )
    ).rejects.toMatchObject({ status: 503 })
  })
})

describe("Telegram's check of a token and its channel", () => {
  let server: Server
  let url: string
  const asked: { path: string; body: unknown }[] = []
  const admin = { status: 'administrator', can_post_messages: true, can_delete_messages: true }
  /** What Telegram says of the bot in a channel, by the channel's name. */
  const members: Record<string, [number, unknown]> = {
    '@news': [200, { ok: true, result: admin }],
    '@group': [200, { ok: true, result: { status: 'administrator', can_delete_messages: true } }],
    '@own': [200, { ok: true, result: { status: 'creator' } }],
    '@member': [200, { ok: true, result: { status: 'member' } }],
    '@silent': [200, { ok: true, result: { ...admin, can_post_messages: false } }],
    '@keeps': [200, { ok: true, result: { ...admin, can_delete_messages: false } }],
    '@nowhere': [400, { ok: false, error_code: 400, description: 'Bad Request: chat not found' }],
    '@kicked': [403, { ok: false, error_code: 403, description: 'Forbidden: bot was kicked' }],
    '@busy': [429, { ok: false, error_code: 429 }]
  }
  const bots: Record<string, [number, unknown]> = {
    good: [200, { ok: true, result: { id: 77, is_bot: true, username: 'news_bot' } }],
    person: [200, { ok: true, result: { id: 78, is_bot: false } }],
    wrong: [401, { ok: false, error_code: 401, description: 'Unauthorized' }],
    malformed: [404, { ok: false, error_code: 404, description: 'Not Found' }],
    down: [502, { ok: false }]
  }

  beforeAll(async () => {
    server = createServer((request, response) => {
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => chunks.push(chunk))
      request.on('end', () => {
        const [, token, method] = /^\/bot([^/]+)\/(\w+)$/.exec(request.url ?? '') ?? []
        const body = JSON.parse(Buffer.concat(chunks).toString()) as { chat_id?: string }
        asked.push({ path: String(method), body })
        const [status, answer] = (method === 'getMe' ? bots[String(token)] : members[String(body.chat_id)]) ?? [500, {}]
        response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(answer))
      })
    })
    await new Promise<void>((resolve) => server.listen(0, resolve))
    url = `http://localhost:${String((server.address() as AddressInfo).port)}`
  })

  afterAll(() => {
    server.close()
  })

  it('accepts a bot that may post and delete, in a channel, in a group, or as its owner', async () => {
    const check = new TelegramChannelCheck(url)

    for (const channel of ['@news', '@group', '@own']) expect(await check.refusalOf('good', channel)).toBeNull()

    expect(asked).toContainEqual({ path: 'getChatMember', body: { chat_id: '@news', user_id: 77 } })
  })

  it('refuses a token that is no bot, and says what the bot lacks in the channel', async () => {
    const check = new TelegramChannelCheck(url)

    for (const [token, channel, refusal] of [
      ['wrong', '@news', CHANNEL_REFUSAL.Token],
      ['malformed', '@news', CHANNEL_REFUSAL.Token],
      ['person', '@news', CHANNEL_REFUSAL.Token],
      ['good', '@nowhere', CHANNEL_REFUSAL.NotFound],
      ['good', '@kicked', CHANNEL_REFUSAL.NotFound],
      ['good', '@member', CHANNEL_REFUSAL.NotAdmin],
      ['good', '@silent', CHANNEL_REFUSAL.NoPostRight],
      ['good', '@keeps', CHANNEL_REFUSAL.NoDeleteRight]
    ] as const) {
      expect([channel, await check.refusalOf(token, channel)]).toEqual([channel, refusal])
    }
  })

  it('answers that Telegram is unavailable, and never throws, when it fails or cannot be reached', async () => {
    const check = new TelegramChannelCheck(url)

    expect(await check.refusalOf('down', '@news')).toBe(CHANNEL_REFUSAL.Unavailable)
    expect(await check.refusalOf('good', '@busy')).toBe(CHANNEL_REFUSAL.Unavailable)
    expect(await new TelegramChannelCheck('http://127.0.0.1:1').refusalOf('good', '@news')).toBe(
      CHANNEL_REFUSAL.Unavailable
    )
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
    await new DestinationTokens(bots, tokens, new FakeCipher('old'), telegram(), clock).save(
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
