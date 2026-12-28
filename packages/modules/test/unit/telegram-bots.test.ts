import 'reflect-metadata'
import type { ChatRepository } from '../../src/service-bot/application/chat-repository.js'
import { AnswerUpdates } from '../../src/service-bot/application/answer-updates.js'
import { incomingOf } from '../../src/service-bot/domain/incoming.js'
import { botUpdateOf } from '../../src/telegram-bots/domain/updates.js'
import { TELEGRAM_FAILURE } from '../../src/telegram-bots/application/telegram-api.js'
import { HttpTelegramBotsApi } from '../../src/telegram-bots/infrastructure/http-telegram-bots-api.js'
import { createManagedBots } from '../../src/telegram-bots/infrastructure/create-managed-bots.js'
import { ManagedBots } from '../../src/telegram-bots/application/managed-bots.js'
import { WatchConnections } from '../../src/telegram-bots/application/watch-connections.js'
import {
  BotTelegramBotsController,
  ChannelConnectionsController
} from '../../src/telegram-bots/interfaces/channel-connections.controller.js'
import { CONNECTION_WATCH, ConnectionsWatcher } from '../../src/telegram-bots/interfaces/connections.watcher.js'
import { TelegramBotsController } from '../../src/telegram-bots/interfaces/telegram-bots.controller.js'
import { TelegramBotsModule, TelegramBotsRunnerModule } from '../../src/telegram-bots/telegram-bots.module.js'
import { CHANNEL_CONNECTIONS } from '../../src/telegram-bots/application/channel-connections.js'
import { USER_TELEGRAM_BOTS } from '../../src/telegram-bots/application/user-telegram-bots.js'
import { MANAGED_BOT_LISTENER } from '../../src/nest/tokens.js'
import type { Database } from '../../src/database/index.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { TelegramBotsStub } from '../support/telegram-bots/telegram-stub.js'

const log = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const clock = { now: (): Date => new Date('2026-12-21T10:00:00Z') }

const factoryOf = (module: object, token: symbol): ((...args: unknown[]) => unknown) => {
  const providers = Reflect.getMetadata('providers', module) as {
    provide?: symbol
    useFactory?: (...args: unknown[]) => unknown
  }[]
  const factory = providers.find((provider) => provider.provide === token)?.useFactory
  if (factory === undefined) throw new Error('no such provider')
  return factory
}

describe('what the service bot and the users bots are told', () => {
  it('reads a managed bot of its owner, and answers one only when its token is kept', async () => {
    const payload = {
      update_id: 7,
      managed_bot: { user: { id: 111 }, bot: { id: 6000, username: 'ann_made_bot', first_name: 'Ann made' } }
    }
    const { id, said } = incomingOf(payload)
    expect(id).toBe(7)
    expect(said).toEqual({
      kind: 'managed',
      language: 'en',
      chatId: '111',
      bot: { id: '6000', username: 'ann_made_bot', name: 'Ann made' }
    })

    const sent: string[] = []
    const api = { send: (_: string, text: string) => Promise.resolve(void sent.push(text)) }
    const outcomes: ('made' | 'updated' | 'ignored')[] = ['ignored', 'made', 'updated']
    const listener = { made: () => Promise.resolve(outcomes.shift() ?? 'ignored') }
    const answers = new AnswerUpdates({} as ChatRepository, api, clock, '', log, listener)
    if (said === undefined) throw new Error('nothing said')

    await answers.handle(said)
    expect(sent).toEqual([])
    await answers.handle(said)
    expect(sent).toEqual([expect.stringContaining('@ann_made_bot')])
    // A token made anew is no new bot: nothing more is said
    await answers.handle(said)
    await new AnswerUpdates({} as ChatRepository, api, clock, '', log).handle(said)
    expect(sent).toHaveLength(1)
  })

  it('confirms an update it cannot read, and reads nothing of a group', () => {
    expect(botUpdateOf({ update_id: 3, message: 'odd' })).toEqual({ id: 3 })
    expect(botUpdateOf('odd')).toEqual({})
    expect(
      botUpdateOf({ update_id: 4, message: { date: 1, chat: { id: -5, type: 'group' }, from: { id: 1 } } })
    ).toEqual({ id: 4 })
  })
})

describe("the calls with a bot's token", () => {
  const telegram = new TelegramBotsStub()
  const token = `5000:${'t'.repeat(35)}`
  let api: HttpTelegramBotsApi

  beforeAll(async () => {
    await telegram.start()
    api = new HttpTelegramBotsApi(telegram.url)
  })

  afterAll(async () => {
    await telegram.stop()
  })

  beforeEach(() => {
    telegram.add({ id: 5000, username: 'ann_bot', name: 'Ann', token })
  })

  it('tells a refusal, a busy bot and an outage apart, never naming the token', async () => {
    const bot = telegram.bots.get(token)
    if (bot === undefined) throw new Error('no bot')
    for (const [status, failure] of [
      [401, TELEGRAM_FAILURE.Refused],
      [409, TELEGRAM_FAILURE.Busy],
      [500, TELEGRAM_FAILURE.Unavailable]
    ] as const) {
      bot.refusal = status
      await expect(api.me(token)).rejects.toMatchObject({
        failure,
        message: `Telegram refused getMe: ${String(status)}`
      })
    }
    await expect(new HttpTelegramBotsApi('http://127.0.0.1:9').me(token)).rejects.toMatchObject({
      failure: TELEGRAM_FAILURE.Unavailable,
      message: 'Telegram could not be reached for getMe'
    })
  })

  it('gives no picture that cannot be had, and no answer of an unknown shape', async () => {
    expect(await api.photo(token, 'small')).toBe('data:image/jpeg;base64,anBlZy1ieXRlcw==')
    telegram.queue({ status: 200, body: { ok: true, result: { file_path: 'a.jpg', file_size: 1_000_000 } } })
    expect(await api.photo(token, 'small')).toBeNull()
    telegram.queue({ status: 200, body: { ok: true, result: { file_path: 'a.jpg' } } }, { status: 404, body: {} })
    expect(await api.photo(token, 'small')).toBeNull()
    telegram.queue(
      { status: 200, body: { ok: true, result: { file_path: 'a.jpg' } } },
      { status: 200, body: 'x'.repeat(70_000), contentType: 'image/jpeg' }
    )
    expect(await api.photo(token, 'small')).toBeNull()
    telegram.queue({ status: 500, body: {} })
    expect(await api.photo(token, 'small')).toBeNull()
    telegram.queue({ status: 200, body: { ok: true, result: { id: 'odd' } } })
    await expect(api.me(token)).rejects.toMatchObject({ failure: TELEGRAM_FAILURE.Unavailable })
  })
})

describe('the wiring of the Telegram bots', () => {
  const database = {} as Database
  const settings = { apiUrl: 'http://localhost:9', token: 't', polls: true, siteUrl: '' }

  it('gives the API its routes with no token of the service, and the runner its listener and its watch', () => {
    expect(Reflect.getMetadata('controllers', TelegramBotsModule)).toEqual([
      TelegramBotsController,
      ChannelConnectionsController,
      BotTelegramBotsController
    ])
    expect(factoryOf(TelegramBotsModule, USER_TELEGRAM_BOTS)(database, null, settings.apiUrl, '', clock)).toBeDefined()
    const encrypting = factoryOf(TelegramBotsModule, USER_TELEGRAM_BOTS)
    expect(encrypting(database, new FakeCipher(), settings.apiUrl, 'flow_bot', clock)).toBeDefined()
    expect(factoryOf(TelegramBotsModule, CHANNEL_CONNECTIONS)({}, database, clock)).toBeDefined()
    const listener = factoryOf(TelegramBotsRunnerModule, MANAGED_BOT_LISTENER)
    expect(listener(database, {}, new FakeCipher(), settings, clock, log)).toBeInstanceOf(ManagedBots)
    const watch = factoryOf(TelegramBotsRunnerModule, CONNECTION_WATCH)
    expect(watch(database, {}, {}, new FakeCipher(), settings, clock, log)).not.toBeNull()
    expect(watch(database, {}, {}, new FakeCipher(), { ...settings, polls: false }, clock, log)).toBeNull()
    const made = createManagedBots({ database, cipher: new FakeCipher(), apiUrl: '', token: 't', clock, log })
    expect(made).toBeInstanceOf(ManagedBots)
  })

  it('runs the watch with the runner and ends with it, or does nothing where the runner does not poll', async () => {
    const ran: AbortSignal[] = []
    const watcher = new ConnectionsWatcher({
      run: (signal: AbortSignal) => Promise.resolve(void ran.push(signal))
    } as never)
    watcher.onApplicationBootstrap()
    await watcher.onApplicationShutdown()
    expect(ran[0]?.aborted).toBe(true)
    const idle = new ConnectionsWatcher(null)
    idle.onApplicationBootstrap()
    await idle.onApplicationShutdown()
  })
})

describe('the routes of the Telegram bots and of a connecting', () => {
  const user = { id: 'u1' } as never

  it('gives what the use cases give, and tells each failure by its HTTP error', async () => {
    const failing = (error: string): Promise<unknown> => Promise.resolve({ ok: false, error })
    const bots = new TelegramBotsController({
      list: () => Promise.resolve({ joined: true, bots: [] }),
      add: (_: string, token: string) => (token === 'ok' ? Promise.resolve({ ok: true, value: {} }) : failing(token))
    } as never)
    expect(await bots.list(user)).toEqual({ joined: true, bots: [] })
    expect(await bots.add(user, { token: 'ok' })).toEqual({})
    for (const [failure, status] of [
      ['not-configured', 503],
      ['unavailable', 503],
      ['limit', 409],
      ['refused', 422]
    ] as const) {
      await expect(bots.add(user, { token: failure })).rejects.toMatchObject({ status })
    }

    let cancelled = true
    const connections = new ChannelConnectionsController({
      of: () => Promise.resolve({ ok: true, value: {} }),
      start: () => failing('not-joined'),
      confirm: () => failing('not-found'),
      cancel: () => Promise.resolve(cancelled)
    } as never)
    expect(await connections.of(user, 'b')).toEqual({})
    await expect(connections.start(user, 'b', { telegramBotId: 'x' })).rejects.toMatchObject({ status: 409 })
    await expect(connections.confirm(user, 'b')).rejects.toMatchObject({ status: 404 })
    expect(await connections.cancel(user, 'b')).toEqual({ deleted: true })
    cancelled = false
    await expect(connections.cancel(user, 'b')).rejects.toMatchObject({ status: 404 })
  })
})

describe('the watch of the waits', () => {
  it('looks until it is stopped, and goes on after a store that fails', async () => {
    const stop = new AbortController()
    let looked = 0
    const connections = {
      pending: () => {
        looked += 1
        return looked === 1 ? Promise.reject(new Error('down')) : Promise.resolve([])
      }
    }
    const pauses: number[] = []
    const watch = new WatchConnections(
      connections as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      clock,
      log,
      (ms) => {
        pauses.push(ms)
        if (pauses.length === 2) stop.abort()
        return Promise.resolve()
      }
    )

    await watch.run(stop.signal)

    expect(looked).toBe(2)
  })
})
