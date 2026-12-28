import { CONNECTION_PROBLEM, CONNECTION_STATE, type BotConfiguration } from '@quaerentor/contracts'
import { ConnectChannel } from '../../src/telegram-bots/application/connect-channel.js'
import { NO_GIFTS, NO_MANAGER_NOTICES } from '../support/manager-fakes.js'
import { pause } from '../../src/telegram-bots/application/pause.js'
import type { ConnectionRecord, UserBotRecord } from '../../src/telegram-bots/application/records.js'
import { TELEGRAM_FAILURE, TelegramCallFailed } from '../../src/telegram-bots/application/telegram-api.js'
import { UserTelegramBotsOfUser } from '../../src/telegram-bots/application/user-telegram-bots.js'
import { WatchConnections } from '../../src/telegram-bots/application/watch-connections.js'
import type { BotUpdate } from '../../src/telegram-bots/domain/updates.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { ownerConfiguration } from '../support/owner-configuration.js'

const at = new Date('2026-12-21T10:00:00Z')
const clock = { now: (): Date => at }
const warned: string[] = []
const log = {
  debug: () => undefined,
  info: () => undefined,
  warn: (_: unknown, message: string) => warned.push(message),
  error: (_: unknown, message: string) => warned.push(message)
}
const configuration: BotConfiguration = { ...ownerConfiguration, destinations: [] }

const waiting: ConnectionRecord = {
  botId: 'bot',
  userId: 'ann',
  userBotId: 'mine',
  telegramUserId: '111',
  state: CONNECTION_STATE.Waiting,
  requestId: 5,
  sharedWith: [],
  createdAt: at,
  expiresAt: new Date(at.getTime() + 60_000)
}

const membership = (more: Partial<Extract<BotUpdate, { kind: 'membership' }>> = {}): BotUpdate => ({
  kind: 'membership',
  fromId: '111',
  chatId: '-1001',
  chatType: 'channel',
  status: 'administrator',
  canPost: true,
  canDelete: true,
  at,
  ...more
})

/** What the connecting is made of, each with its own answer. */
function connectorOf(
  answers: {
    read?: () => unknown
    connect?: () => unknown
    chat?: () => Promise<{ title: string }>
    send?: () => Promise<void>
  } = {}
): { connect: ConnectChannel; saved: ConnectionRecord[] } {
  const saved: ConnectionRecord[] = []
  const connect = new ConnectChannel(
    { update: (connection) => Promise.resolve(saved.push(connection) > 0) },
    {
      read: (() => Promise.resolve(answers.read?.() ?? { ok: true, value: { configuration, version: 1 } })) as never
    },
    {
      connect: (() => Promise.resolve(answers.connect?.() ?? { ok: true })) as never,
      save: (() => Promise.resolve({ ok: true })) as never
    },
    { holding: () => Promise.resolve([]) },
    {
      send: answers.send ?? (() => Promise.resolve()),
      chat: answers.chat ?? (() => Promise.resolve({ title: 'Channel' })),
      photo: () => Promise.resolve(null)
    },
    log,
    { find: () => Promise.resolve(null) },
    NO_MANAGER_NOTICES,
    NO_GIFTS
  )
  return { connect, saved }
}

describe('what a connecting makes of what it hears', () => {
  beforeEach(() => {
    warned.length = 0
  })

  it('ignores another person, a member who is no administrator, and a chat that is no channel', async () => {
    const { connect, saved } = connectorOf()
    for (const said of [
      membership({ fromId: '222' }),
      membership({ status: 'left' }),
      membership({ chatType: 'group' })
    ]) {
      expect(await connect.handle(waiting, said, 't')).toBe(waiting)
    }
    expect(saved).toEqual([])
  })

  it('gives each refusal its problem, and ends the wait only for those that a user cannot put right', async () => {
    const cases: [object, string, string][] = [
      [{ ok: false, error: 'channel-not-admin' }, CONNECTION_PROBLEM.NotAdmin, CONNECTION_STATE.Waiting],
      [{ ok: false, error: 'refused' }, CONNECTION_PROBLEM.TokenRefused, CONNECTION_STATE.Ended],
      [{ ok: false, error: { limit: 'topics' } }, CONNECTION_PROBLEM.Limit, CONNECTION_STATE.Ended],
      [{ ok: false, error: 'invalid-destination' }, CONNECTION_PROBLEM.Unavailable, CONNECTION_STATE.Waiting],
      [{ ok: false, error: 'stale-version' }, CONNECTION_PROBLEM.Unavailable, CONNECTION_STATE.Waiting]
    ]
    for (const [result, problem, state] of cases) {
      const { connect } = connectorOf({ connect: () => result })
      expect(await connect.handle(waiting, membership(), 't')).toMatchObject({ problem, state })
    }
    const gone = connectorOf({ read: () => ({ ok: false, error: 'not-found' }) })
    expect(await gone.connect.handle(waiting, membership(), 't')).toMatchObject({ problem: 'unavailable' })
  })

  it('says when a channel cannot be read or was never found, and goes on where its bot cannot write', async () => {
    const unread = connectorOf({ chat: () => Promise.reject(new Error('down')) })
    expect(await unread.connect.handle(waiting, membership(), 't')).toMatchObject({ problem: 'unavailable' })
    expect(await unread.connect.finish(waiting, 't')).toMatchObject({ problem: 'unavailable' })

    const mute = connectorOf({ send: () => Promise.reject(new Error('blocked')) })
    expect(await mute.connect.handle(waiting, membership(), 't')).toMatchObject({ state: 'connected' })
    expect(warned).toContain("a user's Telegram bot could not write to its owner")
  })
})

describe("a pasted token's failures", () => {
  const list = (me: () => Promise<never>, encrypter: FakeCipher | null): UserTelegramBotsOfUser =>
    new UserTelegramBotsOfUser(
      {} as never,
      { chatOfUser: () => Promise.resolve(null) },
      { me },
      encrypter,
      'flow_service_bot',
      () => Promise.resolve(false),
      clock,
      () => 'id',
      null
    )

  it('refuses where secrets cannot be kept, and passes on what is no answer of Telegram', async () => {
    const down = (): Promise<never> => Promise.reject(new Error('odd'))
    expect(await list(down, null).add('ann', 't')).toMatchObject({ error: 'not-configured' })
    await expect(list(down, new FakeCipher()).add('ann', 't')).rejects.toThrow('odd')
  })
})

describe('the serving of a wait', () => {
  const cipher = new FakeCipher()
  const bot = {
    id: 'mine',
    record: cipher.encrypt('the-token', { table: 'user_telegram_bots', rowId: 'mine', field: 'token' })
  } as UserBotRecord

  const watchOf = (options: {
    connections: (ConnectionRecord | null)[]
    updates?: () => Promise<readonly unknown[]>
    handle?: () => Promise<ConnectionRecord>
    bot?: UserBotRecord | null
    pauses?: number[]
  }): { watch: WatchConnections; changed: ConnectionRecord[] } => {
    const changed: ConnectionRecord[] = []
    const queue = [...options.connections]
    const watch = new WatchConnections(
      {
        pending: () => Promise.resolve([waiting, waiting]),
        ofBot: () => Promise.resolve(queue.shift() ?? null),
        update: (connection) => Promise.resolve(changed.push(connection) > 0)
      },
      { find: () => Promise.resolve(options.bot === undefined ? bot : options.bot) },
      { chatOfUser: () => Promise.resolve({ userId: 'ann', chatId: '111', name: '@ann', joinedAt: at }) },
      {
        handle: options.handle ?? (() => Promise.resolve(waiting)),
        finish: () => Promise.resolve(waiting),
        mayConnect: () => Promise.resolve(true)
      },
      { updates: options.updates ?? (() => Promise.resolve([])) },
      cipher,
      clock,
      log,
      (ms) => Promise.resolve(void options.pauses?.push(ms))
    )
    return { watch, changed }
  }

  const served = async (watch: WatchConnections): Promise<void> => {
    await watch.look(new AbortController().signal)
    await watch.served()
  }

  beforeEach(() => {
    warned.length = 0
  })

  it('serves one asker for a bot, and leaves a wait that is gone, replaced, or whose bot is gone', async () => {
    let asked = 0
    const updates = (): Promise<readonly unknown[]> => {
      asked += 1
      return Promise.resolve([])
    }
    await served(watchOf({ connections: [waiting], updates }).watch)
    expect(asked).toBe(1)
    await served(watchOf({ connections: [{ ...waiting, userBotId: 'other' }], updates }).watch)
    await served(watchOf({ connections: [waiting], updates, bot: null }).watch)
    expect(asked).toBe(1)
  })

  it('waits out an outage, and logs what it cannot answer or serve', async () => {
    const pauses: number[] = []
    let first = true
    const updates = (): Promise<readonly unknown[]> => {
      if (first) {
        first = false
        return Promise.reject(new TelegramCallFailed(TELEGRAM_FAILURE.Unavailable, 'down'))
      }
      return Promise.resolve([
        { update_id: 1, message: { date: 1, chat: { id: 1, type: 'private' }, from: { id: 1 } } }
      ])
    }
    const failing = (): Promise<ConnectionRecord> => Promise.reject(new Error('no'))
    await served(watchOf({ connections: [waiting, waiting], updates, handle: failing, pauses }).watch)
    expect(pauses).toEqual([5000])
    expect(warned).toContain("an update of a user's Telegram bot could not be answered")

    await served(watchOf({ connections: [waiting], updates: () => Promise.reject(new Error('odd')) }).watch)
    expect(warned).toContain('a wait for a channel failed')
  })

  it('pauses until its time or until the runner stops', async () => {
    await pause(1)
    const stop = new AbortController()
    stop.abort()
    await pause(60_000, stop.signal)
  })
})
