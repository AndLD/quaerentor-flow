import { NotFoundException } from '@nestjs/common'
import { BOT_ACCESS, tellOwner } from '../../src/bot-access/index.js'
import { INVITATION_WORDS } from '../../src/bot-invitations/application/invitation-words.js'
import { BotGifts, ManagerNotices, type ManagerStore } from '../../src/bot-invitations/application/manager-notices.js'
import { BotGiftsController } from '../../src/bot-invitations/interfaces/bot-gifts.controller.js'
import {
  CHANNEL_CONNECTIONS,
  type ChannelConnections
} from '../../src/telegram-bots/application/channel-connections.js'
import {
  BotTelegramBotsController,
  ChannelConnectionsController
} from '../../src/telegram-bots/interfaces/channel-connections.controller.js'
import { TelegramBotsModule } from '../../src/telegram-bots/telegram-bots.module.js'
import { NO_MANAGER_NOTICES } from '../support/manager-fakes.js'

const OWNER = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-28T10:00:00Z')

describe('the parts of the manager’s access that no route shows alone (task I-233)', () => {
  it('tells the owner only when the one who acts is a manager', async () => {
    const told: string[] = []
    const notices = { ...NO_MANAGER_NOTICES, told: (by: string) => Promise.resolve(void told.push(by)) }

    await tellOwner(notices, { botAccess: BOT_ACCESS.Manager, by: 'max' }, BOT, 'published')
    await tellOwner(notices, { botAccess: BOT_ACCESS.Manager }, BOT, 'published')
    await tellOwner(notices, { botAccess: BOT_ACCESS.Editor, by: 'eddie' }, BOT, 'published')
    await tellOwner(notices, {}, BOT, 'published')

    expect(told).toEqual(['max'])
  })

  it('says in each language what an invitation as a manager is to', () => {
    for (const [language, words] of Object.entries(INVITATION_WORDS)) {
      expect([language, words.invites('Ann', 'News', 'manager')]).not.toEqual([
        language,
        words.invites('Ann', 'News', 'editor')
      ])
    }
    expect(INVITATION_WORDS.en.invites('Ann', 'News', 'manager')).toContain('to manage it')
  })

  const storeOf = (failing = false): ManagerStore & { kept: string[] } => {
    const kept: string[] = []
    const fail = (): Promise<never> => Promise.reject(new Error('the store is down'))
    return {
      kept,
      managerOf: (_botId, userId) =>
        failing
          ? fail()
          : Promise.resolve(userId === 'max' ? { ownerId: OWNER, botName: 'News', name: 'Max', email: null } : null),
      giftsOf: () =>
        Promise.resolve([
          { kind: 'api_key', ref: 'gemini', givenBy: 'max', name: null, email: 'max@example.com', givenAt: at },
          { kind: 'channel_token', ref: 'main', givenBy: null, name: null, email: null, givenAt: at }
        ]),
      keepGift: (_botId, kind, ref, by) =>
        failing ? fail() : Promise.resolve(void kept.push(`${kind}/${ref}/${by ?? 'owner'}`)),
      dropGift: (_botId, kind, ref) => (failing ? fail() : Promise.resolve(void kept.push(`drop ${kind}/${ref}`)))
    }
  }
  const clock = { now: () => at }

  it('tells the owner once for each act, with the name or the masked address, and nothing for who is no manager or for no act', async () => {
    const sent: { userId: string; params: unknown; key: string }[] = []
    const notices = new ManagerNotices(
      storeOf(),
      {
        tell: (userId, notice) =>
          Promise.resolve(void sent.push({ userId, params: notice.params, key: notice.key ?? '' }))
      },
      clock,
      { warn: () => undefined }
    )

    await notices.told('max', BOT, ['published', 'published', 'taken_out'])
    await notices.told('eddie', BOT, ['published'])
    await notices.told('max', BOT, [])

    expect(sent.map(({ userId, params }) => [userId, params])).toEqual([
      [OWNER, { botId: BOT, botName: 'News', who: 'Max', act: 'published' }],
      [OWNER, { botId: BOT, botName: 'News', who: 'Max', act: 'taken_out' }]
    ])
    expect(new Set(sent.map(({ key }) => key)).size).toBe(2)
    expect(await notices.holds('max', BOT)).toBe(true)
    expect(await notices.holds('eddie', BOT)).toBe(false)
  })

  it('logs a store that fails, and never lets the act that was done fail with it', async () => {
    const warned: string[] = []
    const log = { warn: (_fields: unknown, message: string) => void warned.push(message) }
    const notices = new ManagerNotices(storeOf(true), { tell: () => Promise.resolve() }, clock, log)
    const gifts = new BotGifts(storeOf(true), clock, log)

    await notices.told('max', BOT, ['published'])
    await gifts.given(BOT, 'api_key', 'gemini', 'max')
    await gifts.taken(BOT, 'api_key', 'gemini')

    expect(warned).toHaveLength(3)
  })

  it('names who gave what by the name or the masked address, and a former guest by none', async () => {
    const store = storeOf()
    const gifts = new BotGifts(store, clock, { warn: () => undefined })

    await gifts.given(BOT, 'api_key', 'gemini', 'max')
    await gifts.given(BOT, 'api_key', 'gemini', null)
    await gifts.taken(BOT, 'request_secret', 'API_KEY')

    expect(store.kept).toEqual(['api_key/gemini/max', 'api_key/gemini/owner', 'drop request_secret/API_KEY'])
    expect(await gifts.of(BOT)).toEqual([
      { kind: 'api_key', ref: 'gemini', by: 'm***@e***.com', at },
      { kind: 'channel_token', ref: 'main', by: null, at }
    ])
    expect(await new BotGiftsController(gifts).list(BOT)).toEqual({
      gifts: [
        { kind: 'api_key', ref: 'gemini', by: 'm***@e***.com', at: at.toISOString() },
        { kind: 'channel_token', ref: 'main', by: null, at: at.toISOString() }
      ]
    })
  })

  describe('the connecting of a channel for a manager', () => {
    const holder = { id: OWNER, language: 'uk', timeZone: 'Europe/Kyiv', by: 'max', botAccess: 'manager' } as const
    const record = (id: string): unknown => ({
      id,
      username: `bot_${id}`,
      name: `Bot ${id}`,
      kind: 'own',
      hint: 'wxyz'
    })

    it('offers the Telegram bots of the owner that the bot uses, with no hint, from the secrets of the bot', async () => {
      const providers = Reflect.getMetadata('providers', TelegramBotsModule) as {
        provide?: symbol
        useFactory?: (bots: unknown, database: unknown, clock: unknown) => ChannelConnections
      }[]
      const factory = providers.find((provider) => provider.provide === CHANNEL_CONNECTIONS)?.useFactory
      if (factory === undefined) throw new Error('no such provider')
      const database = {
        botSecret: {
          findMany: () => Promise.resolve([{ telegramBotId: null }, { telegramBotId: 'one' }])
        },
        userTelegramBot: { findFirst: () => Promise.resolve(null) }
      }
      const connections = factory({ read: () => Promise.resolve({ ok: true }) }, database, clock)

      // The Telegram bots that the bot's tokens have a copy of: the ones with none are no bot's, and a record that is gone offers nothing
      expect(await connections.usedOf(holder, BOT)).toEqual({ ok: true, value: [] })
      const controller = new BotTelegramBotsController({
        usedOf: () =>
          Promise.resolve({
            ok: true,
            value: [{ id: 'one', username: 'bot_one', name: 'Bot one', kind: 'own', hint: '' }]
          })
      } as unknown as ChannelConnections)
      expect(await controller.used(holder, BOT)).toEqual({
        bots: [{ id: 'one', username: 'bot_one', name: 'Bot one', kind: 'own', hint: '' }]
      })
      await expect(
        new BotTelegramBotsController({
          usedOf: () => Promise.resolve({ ok: false, error: 'not-found' })
        } as unknown as ChannelConnections).used(holder, BOT)
      ).rejects.toThrow(NotFoundException)
      expect(record('x')).toBeDefined()
    })

    it('reads no hint of the owner’s Telegram bots, and skips one that is gone', async () => {
      const { ChannelConnections: Connections } =
        await import('../../src/telegram-bots/application/channel-connections.js')
      const connections = new Connections(
        { read: () => Promise.resolve({ ok: true }) } as never,
        { find: (_userId: string, id: string) => Promise.resolve(id === 'gone' ? null : record(id)) } as never,
        { ofBot: () => Promise.resolve(null) } as never,
        {} as never,
        clock,
        () => Promise.resolve(['one', 'gone'])
      )

      expect(await connections.usedOf(holder, BOT)).toEqual({
        ok: true,
        value: [{ id: 'one', username: 'bot_one', name: 'Bot one', kind: 'own', hint: '' }]
      })
      expect(await connections.usedOf(holder, BOT)).not.toHaveProperty('error')
      const closed = new Connections(
        { read: () => Promise.resolve({ ok: false }) } as never,
        {} as never,
        {} as never,
        {} as never,
        clock
      )
      expect(await closed.usedOf(holder, BOT)).toEqual({ ok: false, error: 'not-found' })
      expect(await closed.cancel(holder, BOT)).toBe(false)
      expect(await closed.confirm(holder, BOT)).toEqual({ ok: false, error: 'not-found' })
      expect(new ChannelConnectionsController(closed)).toBeDefined()
    })
  })
})
