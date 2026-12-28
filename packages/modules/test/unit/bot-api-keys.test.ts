import type { ApiKeyProvider } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import type { BotGifting, ManagerNoticing } from '../../src/bot-access/index.js'
import { NO_GIFTS, NO_MANAGER_NOTICES } from '../support/manager-fakes.js'
import { RUN_TRIGGER } from '@quaerentor/kernel'
import { RunKeys } from '../../src/service-keys/index.js'
import {
  ApiKeys,
  BotApiKeys,
  chooseKey,
  failingBotKey,
  KEY_SOURCE,
  rotateBotApiKeys,
  UserKeys
} from '../../src/accounts/index.js'
import { BotApiKeysController } from '../../src/accounts/interfaces/bot-api-keys.controller.js'
import type { User } from '../../src/accounts/domain/user.js'
import { keysAre } from '../support/key-check.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { MemoryBotKeys } from '../support/memory-bot-keys.js'
import { MemoryKeys } from '../support/memory-keys.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

const ANN = 'ann'
const BOB = 'bob'
const NEWS = 'bot-news'
const OTHER = 'bot-other'
const at = new Date('2026-12-31T10:00:00Z')
const clock = { now: () => at }
const ACCOUNT_KEY = 'account-key-of-ann-0000000000'
const OWN_KEY = 'own-key-of-the-news-bot-1111111'

/** The user Ann with two bots, Bob with one, and the stores and the runner's side over them. */
function setUp(): {
  accounts: MemoryKeys
  bots: MemoryBotKeys
  notifier: RecordingNotifier
  account: ApiKeys
  own: BotApiKeys
  runner: UserKeys
} {
  const accounts = new MemoryKeys()
  const bots = new MemoryBotKeys(
    new Map([
      [NEWS, { userId: ANN, name: 'News' }],
      [OTHER, { userId: ANN, name: 'Other' }],
      ['bot-bobs', { userId: BOB, name: 'Bobs' }]
    ])
  )
  const notifier = new RecordingNotifier()
  return {
    accounts,
    bots,
    notifier,
    account: new ApiKeys(accounts, new FakeCipher(), keysAre(), clock, notifier),
    own: new BotApiKeys(bots, new FakeCipher(), keysAre(), clock, notifier),
    runner: new UserKeys(accounts, new FakeCipher(), notifier, bots)
  }
}

describe('the choice of the key of a provider (I-188)', () => {
  it.each([
    { bot: true, account: true, chosen: KEY_SOURCE.Bot },
    { bot: true, account: false, chosen: KEY_SOURCE.Bot },
    { bot: false, account: true, chosen: KEY_SOURCE.Account },
    { bot: false, account: false, chosen: null }
  ])(
    'goes to $chosen when the bot has its own key: $bot, the account has one: $account',
    ({ bot, account, chosen }) => {
      expect(chooseKey({ bot, account })).toBe(chosen)
    }
  )

  it('opens, for each mix of keys, the bot’s own key of a provider, else the account’s, else none', async () => {
    const { account, own, runner } = setUp()
    // Gemini: both; Tavily: the account's alone; and a third bot with neither
    await account.save(ANN, 'gemini', ACCOUNT_KEY)
    await account.save(ANN, 'tavily', ACCOUNT_KEY)
    await own.save(ANN, NEWS, 'gemini', OWN_KEY)

    expect((await runner.open(ANN, 'gemini', NEWS))?.key).toBe(OWN_KEY)
    expect((await runner.open(ANN, 'gemini', NEWS))?.owner).toEqual({
      source: 'bot',
      botId: NEWS,
      botName: 'News'
    })
    // A bot with a key of Gemini and none of Tavily uses the account's Tavily
    expect((await runner.open(ANN, 'tavily', NEWS))?.key).toBe(ACCOUNT_KEY)
    expect((await runner.open(ANN, 'tavily', NEWS))?.owner).toEqual({ source: 'account' })
    // Another bot of the account has no key of its own and uses the account's
    expect((await runner.open(ANN, 'gemini', OTHER))?.key).toBe(ACCOUNT_KEY)
    // A request of no bot (the tags of a library entry) is the account's, whatever its bots hold
    expect(await runner.keyOf(ANN, 'gemini')).toBe(ACCOUNT_KEY)
    // A bot's own key is no one else's: Bob's account has none
    expect(await runner.open(BOB, 'gemini', 'bot-bobs')).toBeNull()
  })

  it('opens a bot’s own key where the account has none, and none where neither has', async () => {
    const { own, runner } = setUp()
    await own.save(ANN, NEWS, 'tavily', OWN_KEY)

    expect((await runner.open(ANN, 'tavily', NEWS))?.key).toBe(OWN_KEY)
    expect(await runner.open(ANN, 'tavily', OTHER)).toBeNull()
    expect(await runner.open(ANN, 'gemini', NEWS)).toBeNull()
  })

  it('never falls back to the account’s key when the bot’s own fails or is spent, and names the key, the provider and the bot', async () => {
    const { account, own, runner, notifier } = setUp()
    await account.save(ANN, 'gemini', ACCOUNT_KEY)
    await own.save(ANN, NEWS, 'gemini', OWN_KEY)

    for (const state of ['invalid', 'quota_used_up'] as const) {
      const opened = await runner.open(ANN, 'gemini', NEWS)
      await opened?.found(state)
      // Whatever the state, the next run opens the same own key, never the account's
      expect((await runner.open(ANN, 'gemini', NEWS))?.key).toBe(OWN_KEY)
      expect(opened?.named('Gemini answered 429')).toContain('own key of the bot "News"')
      expect(opened?.named('Gemini answered 429')).toContain('Gemini')
      expect(opened?.named('Gemini answered 429')).toContain('the key of the account is not used in its place')
      expect(opened?.named('Gemini answered 429')).not.toContain(OWN_KEY)
    }
    // The user is told of this bot's key, apart from the account's, naming the bot
    expect(notifier.told.filter(({ kind }) => kind === NOTIFICATION_KIND.ApiKeyFailing)).toEqual([
      expect.objectContaining({
        params: { service: 'Gemini', state: 'invalid', botName: 'News', botId: NEWS }
      })
    ])
    expect(notifier.ongoing.has(`${ANN} ${failingBotKey(NEWS, 'gemini')}`)).toBe(true)
    expect(notifier.ongoing.has(`${ANN} api-key:gemini`)).toBe(false)
  })

  it('names nothing of a key that works, or of the account’s key that fails, and writes each state to its own key', async () => {
    const { accounts, bots, account, own, runner } = setUp()
    await account.save(ANN, 'gemini', ACCOUNT_KEY)
    await own.save(ANN, NEWS, 'tavily', OWN_KEY)

    const ownOpened = await runner.open(ANN, 'tavily', NEWS)
    await ownOpened?.found('valid')
    expect(ownOpened?.named('a reason')).toBe('a reason')
    const accountOpened = await runner.open(ANN, 'gemini', NEWS)
    await accountOpened?.found('invalid')
    expect(accountOpened?.named('a reason')).toBe('a reason')
    await ownOpened?.found('quota_used_up')

    expect(accounts.keys.get(`${ANN}/gemini`)?.state).toBe('invalid')
    expect(bots.keys.get(`${NEWS}/tavily`)?.state).toBe('quota_used_up')
    expect(accounts.keys.has(`${ANN}/tavily`)).toBe(false)
  })
})

describe("a bot's own keys, as the account's are kept (record 0008)", () => {
  it('are checked, kept encrypted with their hint, listed by hint and state, replaced and deleted', async () => {
    const { bots, own } = setUp()

    const status = { provider: 'gemini', hint: '…1111', state: 'valid', updatedAt: at }
    expect(await own.save(ANN, NEWS, 'gemini', OWN_KEY)).toEqual({ ok: true, value: status })
    expect(await own.list(ANN, NEWS)).toEqual([status])
    expect(bots.keys.get(`${NEWS}/gemini`)?.record).not.toContain(OWN_KEY)
    expect(await own.ofUser(ANN)).toEqual([{ botId: NEWS, name: 'News', providers: ['gemini'] }])
    expect(await own.ofUser(BOB)).toEqual([])
    expect(await own.save(ANN, NEWS, 'gemini', `${OWN_KEY}-new`)).toMatchObject({ value: { hint: '…-new' } })
    expect(bots.keys.size).toBe(1)
    expect(await own.delete(ANN, NEWS, 'gemini')).toBe(true)
    expect(await own.delete(ANN, NEWS, 'gemini')).toBe(false)
    expect(await own.list(ANN, NEWS)).toEqual([])
  })

  it('belong to the bot’s user alone, and a record of one bot does not open for another', async () => {
    const { bots, own, runner } = setUp()

    expect(await own.save(BOB, NEWS, 'gemini', OWN_KEY)).toEqual({ ok: false, error: 'not-found' })
    expect(await own.save(ANN, 'no-such-bot', 'gemini', OWN_KEY)).toEqual({ ok: false, error: 'not-found' })
    expect(await own.list(BOB, NEWS)).toBeNull()
    expect(await own.delete(BOB, NEWS, 'gemini')).toBe(false)
    await own.save(ANN, NEWS, 'gemini', OWN_KEY)
    // A record copied to another bot's row is refused there
    const stored = bots.keys.get(`${NEWS}/gemini`)
    if (stored === undefined) throw new Error('the key was not stored')
    bots.keys.set(`${OTHER}/gemini`, { ...stored, botId: OTHER })
    await expect(runner.open(ANN, 'gemini', OTHER)).rejects.toThrow()
  })

  it('are refused by their provider or when no key pair is configured, and are kept with a spent quota', async () => {
    const { bots } = setUp()
    const notifier = new RecordingNotifier()
    const withVerdict = (verdict: 'refused' | 'unavailable' | 'quota_used_up'): BotApiKeys =>
      new BotApiKeys(bots, new FakeCipher(), keysAre(verdict), clock, notifier)

    expect(await withVerdict('refused').save(ANN, NEWS, 'gemini', OWN_KEY)).toEqual({ ok: false, error: 'refused' })
    expect(await withVerdict('unavailable').save(ANN, NEWS, 'gemini', OWN_KEY)).toEqual({
      ok: false,
      error: 'unavailable'
    })
    expect(bots.keys.size).toBe(0)
    expect(await withVerdict('quota_used_up').save(ANN, NEWS, 'gemini', OWN_KEY)).toMatchObject({
      value: { state: 'quota_used_up' }
    })
    expect(await new BotApiKeys(bots, null, keysAre(), clock, notifier).save(ANN, NEWS, 'tavily', OWN_KEY)).toEqual({
      ok: false,
      error: 'not-configured'
    })
  })

  it('end the notice of their failing when they are replaced or deleted, without touching the account’s', async () => {
    const { own, runner, notifier } = setUp()
    await own.save(ANN, NEWS, 'gemini', OWN_KEY)
    await (await runner.open(ANN, 'gemini', NEWS))?.found('invalid')
    notifier.ongoing.set(`${ANN} api-key:gemini`, { kind: NOTIFICATION_KIND.ApiKeyFailing, params: {} })

    await own.save(ANN, NEWS, 'gemini', `${OWN_KEY}-new`)
    await own.delete(ANN, NEWS, 'gemini')

    // The first save, the replacing one and the deletion each end the notice of this bot's key, and none ends the account's
    expect(notifier.settled).toEqual(Array(3).fill(`${ANN} ${failingBotKey(NEWS, 'gemini')}`))
  })

  it('are moved to the current key pair by the rotation, and open as before', async () => {
    const { bots, own } = setUp()
    const old = new BotApiKeys(bots, new FakeCipher('old'), keysAre(), clock, new RecordingNotifier())
    await old.save(ANN, NEWS, 'gemini', OWN_KEY)
    await old.save(ANN, OTHER, 'tavily', ACCOUNT_KEY)
    expect(await own.list(ANN, NEWS)).toHaveLength(1)

    expect(await rotateBotApiKeys(bots, new FakeCipher('new'), 'new', 1)).toBe(1)
    expect(await rotateBotApiKeys(bots, new FakeCipher('new'), 'new', 5)).toBe(1)
    expect(await rotateBotApiKeys(bots, new FakeCipher('new'), 'new', 5)).toBe(0)

    expect([...bots.keys.values()].map(({ keyId }) => keyId)).toEqual(['new', 'new'])
    const moved = new UserKeys(new MemoryKeys(), new FakeCipher('new'), new RecordingNotifier(), bots)
    expect((await moved.open(ANN, 'gemini', NEWS))?.key).toBe(OWN_KEY)
    expect((await moved.open(ANN, 'tavily', OTHER))?.key).toBe(ACCOUNT_KEY)
  })
})

describe('a bot whose own key is saved while it is deleted (I-188)', () => {
  it('keeps nothing, and says the bot is not found', async () => {
    const { bots, notifier } = setUp()
    const racing = new BotApiKeys(
      bots,
      new FakeCipher(),
      {
        // The bot is deleted while the provider is asked
        verdictOf: () => {
          bots.bots.delete(NEWS)
          return Promise.resolve('valid')
        }
      },
      clock,
      notifier
    )

    expect(await racing.save(ANN, NEWS, 'gemini', OWN_KEY)).toEqual({ ok: false, error: 'not-found' })
    expect(bots.keys.size).toBe(0)
  })
})

describe('what a run of a bot spends (I-188)', () => {
  it('is the bot’s own key for a scheduled run, a manual one, a preview and a channel test, and the account’s when it has none', async () => {
    const { account, own, runner } = setUp()
    await account.save(ANN, 'gemini', ACCOUNT_KEY)
    await own.save(ANN, NEWS, 'gemini', OWN_KEY)
    const runKeys = new RunKeys(runner, { hasRoom: () => Promise.resolve(false) }, () => {
      throw new Error('the service has no key here')
    })

    for (const trigger of [RUN_TRIGGER.Scheduled, RUN_TRIGGER.Manual, RUN_TRIGGER.Preview, RUN_TRIGGER.ChannelTest]) {
      expect((await runKeys.open({ userId: ANN, botId: NEWS, trigger }, 'gemini'))?.key).toBe(OWN_KEY)
      expect((await runKeys.open({ userId: ANN, botId: OTHER, trigger }, 'gemini'))?.key).toBe(ACCOUNT_KEY)
    }
  })
})

describe('the key of a provider, whatever the provider is', () => {
  it('is chosen the same for every provider the service knows', async () => {
    const { account, own, runner } = setUp()
    const providers: ApiKeyProvider[] = ['gemini', 'tavily']
    for (const provider of providers) {
      await account.save(ANN, provider, ACCOUNT_KEY)
      await own.save(ANN, NEWS, provider, `${OWN_KEY}-${provider}`)
      expect((await runner.open(ANN, provider, NEWS))?.key).toBe(`${OWN_KEY}-${provider}`)
      expect((await runner.open(ANN, provider, OTHER))?.key).toBe(ACCOUNT_KEY)
    }
  })
})

describe("the routes of a bot's own keys", () => {
  const user = (id: string): User => ({ id }) as User
  const controllerOf = (
    verdict: 'valid' | 'refused' | 'unavailable' = 'valid',
    configured = true,
    managing: {
      readonly notices?: ManagerNoticing
      readonly gifts?: BotGifting
      readonly accountKeys?: readonly string[]
    } = {}
  ): {
    controller: BotApiKeysController
    store: MemoryBotKeys
  } => {
    const { bots } = setUp()
    return {
      store: bots,
      controller: new BotApiKeysController(
        new BotApiKeys(bots, configured ? new FakeCipher() : null, keysAre(verdict), clock, new RecordingNotifier()),
        { list: () => Promise.resolve((managing.accountKeys ?? []).map((provider) => ({ provider }) as never)) },
        managing.notices ?? NO_MANAGER_NOTICES,
        managing.gifts ?? NO_GIFTS
      )
    }
  }

  it('answer the hints of the keys, the bots that have one, and a deletion, and no key', async () => {
    const { controller } = controllerOf()

    const status = { provider: 'gemini', hint: '…1111', state: 'valid', updatedAt: at.toISOString() }
    expect(await controller.save(user(ANN), NEWS, 'gemini', { key: OWN_KEY })).toEqual(status)
    expect(await controller.list(user(ANN), NEWS)).toEqual({ keys: [status], serviceKeys: false, accountProviders: [] })
    expect(await controller.ofUser(user(ANN))).toEqual({ bots: [{ botId: NEWS, name: 'News', providers: ['gemini'] }] })
    expect(JSON.stringify(await controller.list(user(ANN), NEWS))).not.toContain(OWN_KEY)
    expect(await controller.delete(user(ANN), NEWS, 'gemini')).toEqual({ deleted: true })
    await expect(controller.delete(user(ANN), NEWS, 'gemini')).rejects.toMatchObject({ status: 404 })
  })

  it('lets a manager give and take away the bot’s own key, tells the owner, and tells them which account keys the owner has, with no hint', async () => {
    const told: string[] = []
    const gifts: string[] = []
    const { controller } = controllerOf('valid', true, {
      accountKeys: ['tavily'],
      notices: {
        told: (by, _botId, acts) => Promise.resolve(void told.push(`${by}:${acts.join('+')}`)),
        holds: () => Promise.resolve(true)
      },
      gifts: {
        given: (_botId, kind, ref, by) => Promise.resolve(void gifts.push(`${kind}/${ref}/${by ?? 'owner'}`)),
        taken: (_botId, kind, ref) => Promise.resolve(void gifts.push(`taken ${kind}/${ref}`))
      }
    })
    const manager = { id: ANN, language: 'uk', timeZone: 'Europe/Kyiv', by: 'max', botAccess: 'manager' } as const

    await controller.save(manager, NEWS, 'gemini', { key: OWN_KEY })
    expect(await controller.list(manager, NEWS)).toMatchObject({ accountProviders: ['tavily'] })
    await controller.delete(manager, NEWS, 'gemini')
    await controller.save(user(ANN), NEWS, 'gemini', { key: OWN_KEY })

    expect(told).toEqual(['max:key_given', 'max:key_removed'])
    expect(gifts).toEqual(['api_key/gemini/max', 'taken api_key/gemini', 'api_key/gemini/owner'])
  })

  it('are 404 for a bot of another user, an unknown bot and a provider the service does not know', async () => {
    const { controller } = controllerOf()

    await expect(controller.list(user(BOB), NEWS)).rejects.toMatchObject({ status: 404 })
    await expect(controller.save(user(BOB), NEWS, 'gemini', { key: OWN_KEY })).rejects.toMatchObject({ status: 404 })
    await expect(controller.delete(user(BOB), NEWS, 'gemini')).rejects.toMatchObject({ status: 404 })
    await expect(controller.save(user(ANN), 'nobody', 'gemini', { key: OWN_KEY })).rejects.toMatchObject({
      status: 404
    })
    expect(() => controller.save(user(ANN), NEWS, 'openai', { key: OWN_KEY })).toThrow('No such provider')
  })

  it('refuse a key its provider refuses, tell that the provider does not answer, and that no key pair is configured', async () => {
    await expect(
      controllerOf('refused').controller.save(user(ANN), NEWS, 'gemini', { key: OWN_KEY })
    ).rejects.toMatchObject({ status: 422 })
    await expect(
      controllerOf('unavailable').controller.save(user(ANN), NEWS, 'gemini', { key: OWN_KEY })
    ).rejects.toMatchObject({ status: 503, response: { code: 'provider_unavailable' } })
    await expect(
      controllerOf('valid', false).controller.save(user(ANN), NEWS, 'gemini', { key: OWN_KEY })
    ).rejects.toMatchObject({ status: 503 })
  })
})
