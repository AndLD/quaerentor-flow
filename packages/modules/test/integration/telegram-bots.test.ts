import {
  type ChannelConnection,
  CONNECTION_PROBLEM,
  CONNECTION_STATE,
  type Destination,
  newChannelTemplate,
  TELEGRAM_BOT_KIND
} from '@quaerentor/contracts'
import { BOT_ACCESS } from '../../src/bot-access/index.js'
import { BotSecrets } from '../../src/bots/application/bot-secrets.js'
import { type BotOwner, Bots } from '../../src/bots/application/bots.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { DestinationTokens } from '../../src/bots/application/destination-tokens.js'
import { tokenPlace } from '../../src/bots/application/token-place.js'
import { createTokenCopies } from '../../src/bots/infrastructure/create-token-copies.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { PrismaChannelHolders } from '../../src/bots/infrastructure/prisma-channel-holders.js'
import { PrismaDestinationTokenRepository } from '../../src/bots/infrastructure/prisma-destination-token-repository.js'
import { PrismaRequestSecretRepository } from '../../src/bots/infrastructure/prisma-request-secret-repository.js'
import { TelegramChannelCheck } from '../../src/bots/infrastructure/telegram-channel-check.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaDataExportReader } from '../../src/account-data/infrastructure/prisma-data-export-reader.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { PrismaChatRepository } from '../../src/service-bot/infrastructure/prisma-chat-repository.js'
import { serviceBotDownOf } from '../../src/service-bot/index.js'
import { ChannelConnections } from '../../src/telegram-bots/application/channel-connections.js'
import { ConnectChannel } from '../../src/telegram-bots/application/connect-channel.js'
import { ManagedBots } from '../../src/telegram-bots/application/managed-bots.js'
import { userBotPlace } from '../../src/telegram-bots/application/token-place.js'
import { MAX_BOTS_OF_A_USER, UserTelegramBotsOfUser } from '../../src/telegram-bots/application/user-telegram-bots.js'
import { WatchConnections } from '../../src/telegram-bots/application/watch-connections.js'
import { HttpTelegramBotsApi } from '../../src/telegram-bots/infrastructure/http-telegram-bots-api.js'
import { PrismaConnectionRepository } from '../../src/telegram-bots/infrastructure/prisma-connection-repository.js'
import { PrismaUserBotRepository } from '../../src/telegram-bots/infrastructure/prisma-user-bot-repository.js'
import { BotGifts, ManagerNotices } from '../../src/bot-invitations/application/manager-notices.js'
import { PrismaManagerStore } from '../../src/bot-invitations/infrastructure/prisma-manager-store.js'
import { createUser } from '../support/accounts/create-user.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { type StubBot, TelegramBotsStub } from '../support/telegram-bots/telegram-stub.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const SECOND = '00000000-0000-4000-8000-0000000000b2'
const BOBS = '00000000-0000-4000-8000-0000000000b3'
const ANN_TG = 111
const BOB_TG = 222
const EVE_TG = 333
const MANAGER = '9000:manager-token-of-the-service-bot-xx'
const OWN = `5000:${'own'.repeat(11)}`
const MADE = `6000:${'made'.repeat(9)}`
const CHANNEL = '-1001234567890'
const at = new Date('2026-12-21T10:00:00Z')

const logged: string[] = []
const log = {
  debug: (_: unknown, message: string) => logged.push(message),
  info: (fields: unknown, message: string) => logged.push(`${JSON.stringify(fields)} ${message}`),
  warn: (fields: unknown, message: string) => logged.push(`${JSON.stringify(fields)} ${message}`),
  error: (fields: unknown, message: string) => logged.push(`${JSON.stringify(fields)} ${message}`)
}

const newDestination = (id: string, channel: string): Destination => ({
  id,
  network: 'telegram',
  channel,
  template: newChannelTemplate('uk'),
  mode: 'live'
})

describe("a user's Telegram bots and the connecting of a channel", () => {
  const telegram = new TelegramBotsStub()
  const cipher = new FakeCipher()
  let now = at
  const clock = { now: () => now }
  let database: Database
  let drop: () => Promise<void>
  let bots: Bots
  let tokens: DestinationTokens
  let secrets: BotSecrets
  let userBots: PrismaUserBotRepository
  let connections: PrismaConnectionRepository
  let chats: PrismaChatRepository
  let api: HttpTelegramBotsApi
  let list: UserTelegramBotsOfUser
  let managed: ManagedBots
  let waits: ChannelConnections
  let watch: WatchConnections
  let ids = 0
  let notices: ManagerNotices
  let gifts: BotGifts
  const told: { userId: string; notice: { kind: string; params?: Record<string, unknown> } }[] = []

  const newId = (): string => `00000000-0000-4000-9000-${String(++ids).padStart(12, '0')}`
  const owner = (id: string): BotOwner => ({ id, language: 'uk', timeZone: 'Europe/Kyiv' })

  beforeAll(async () => {
    const test = await createTestDatabase('telegram_bots')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await telegram.start()
    api = new HttpTelegramBotsApi(telegram.url)
    userBots = new PrismaUserBotRepository(database)
    connections = new PrismaConnectionRepository(database)
    chats = new PrismaChatRepository(database)
    const repository = new PrismaBotRepository(database)
    bots = new Bots(repository, new BotSchedules(new InMemoryJobQueue()), clock, newId, largeLimits())
    const destinationRepository = new PrismaDestinationTokenRepository(database)
    tokens = new DestinationTokens(bots, destinationRepository, cipher, new TelegramChannelCheck(telegram.url), clock)
    secrets = new BotSecrets(destinationRepository, new PrismaRequestSecretRepository(database), cipher)
    const copies = createTokenCopies(database, cipher)
    list = new UserTelegramBotsOfUser(
      userBots,
      chats,
      api,
      cipher,
      'flow_service_bot',
      serviceBotDownOf(database),
      clock,
      newId,
      copies
    )
    managed = new ManagedBots(userBots, chats, secrets, api, cipher, MANAGER, clock, newId, log, () =>
      Promise.resolve()
    )
    waits = new ChannelConnections(bots, userBots, connections, chats, clock, async (botId) =>
      (await database.botSecret.findMany({ where: { botId, telegramBotId: { not: null } } })).flatMap((secret) =>
        secret.telegramBotId === null ? [] : [secret.telegramBotId]
      )
    )
    const managerStore = new PrismaManagerStore(database)
    notices = new ManagerNotices(
      managerStore,
      { tell: (userId, notice) => Promise.resolve(void told.push({ userId, notice })) },
      clock,
      log
    )
    gifts = new BotGifts(managerStore, clock, log)
    const connect = new ConnectChannel(
      connections,
      bots,
      tokens,
      new PrismaChannelHolders(database),
      api,
      log,
      userBots,
      notices,
      gifts,
      () => `channel-${String(++ids)}`
    )
    watch = new WatchConnections(connections, userBots, chats, connect, api, cipher, clock, log, () =>
      Promise.resolve()
    )
  })

  beforeEach(async () => {
    now = at
    logged.length = 0
    told.length = 0
    telegram.bots.clear()
    telegram.chats.clear()
    telegram.sent.length = 0
    telegram.offsets.clear()
    await database.botGift.deleteMany()
    await database.botGuest.deleteMany()
    await database.channelConnection.deleteMany()
    await database.botSecret.deleteMany()
    await database.userTelegramBot.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.telegramChat.deleteMany()
    await database.user.deleteMany()
    await createUser(database, ANN, at)
    await createUser(database, BOB, at)
    await chats.join({ userId: ANN, chatId: String(ANN_TG), name: '@ann', joinedAt: at })
    await chats.join({ userId: BOB, chatId: String(BOB_TG), name: '@bob', joinedAt: at })
    await makeBot(BOT, ANN, 'News')
    await makeBot(SECOND, ANN, 'Sport')
    await makeBot(BOBS, BOB, 'Bobs')
    telegram.add({ id: 9000, username: 'flow_service_bot', name: 'Flow', token: MANAGER })
    telegram.add({ id: 5000, username: 'ann_news_bot', name: 'Ann news', token: OWN })
    telegram.add({ id: 6000, username: 'ann_made_bot', name: 'Ann made', token: MADE })
  })

  afterAll(async () => {
    await telegram.stop()
    await database.$disconnect()
    await drop()
  })

  async function makeBot(id: string, userId: string, name: string): Promise<void> {
    await new PrismaBotRepository(database).create(
      {
        id,
        userId,
        name,
        state: 'active',
        runnerGroup: 'default',
        version: 1,
        configuration: { ...ownerConfiguration, destinations: [] },
        tokens: [],
        createdAt: at,
        updatedAt: at
      },
      10
    )
  }

  const destinationsOf = async (botId: string, userId = ANN): Promise<Destination[]> => {
    const bot = await bots.read({ id: userId }, botId)
    if (!bot.ok) throw new Error('no bot')
    return bot.value.configuration.destinations
  }

  const tokenOfDestination = async (botId: string, destinationId: string): Promise<string | null> =>
    secrets.tokenOf(botId, destinationId)

  const stubBot = (token: string): StubBot => {
    const bot = telegram.bots.get(token)
    if (bot === undefined) throw new Error('no such bot in the stub')
    return bot
  }

  const ownBot = async (userId = ANN, token = OWN): Promise<string> => {
    const added = await list.add(userId, token)
    if (!added.ok) throw new Error(added.error)
    return added.value.id
  }

  const start = async (botId: string, userBotId: string, userId = ANN): Promise<ChannelConnection | undefined> => {
    const started = await waits.start(owner(userId), botId, userBotId)
    if (!started.ok) throw new Error(started.error)
    return started.value.connection
  }

  const stateOf = async (botId: string, userId = ANN): Promise<ChannelConnection | undefined> => {
    const answer = await waits.of(owner(userId), botId)
    if (!answer.ok) throw new Error(answer.error)
    return answer.value.connection
  }

  const serve = async (): Promise<void> => {
    await watch.look(new AbortController().signal)
    await watch.served()
  }

  const seconds = (): number => Math.floor(now.getTime() / 1000)

  const added = (token: string, chat = CHANNEL, from = ANN_TG, rights = { post: true, delete: true }): void => {
    telegram.push(token, {
      my_chat_member: {
        date: seconds(),
        chat: { id: Number(chat), type: 'channel' },
        from: { id: from },
        new_chat_member: { status: 'administrator', can_post_messages: rights.post, can_delete_messages: rights.delete }
      }
    })
  }

  const channel = (id = CHANNEL, more: { username?: string; photo?: boolean } = {}, botId = 5000): void => {
    telegram.chat(id, { title: 'Ann channel', ...more }).rights.set(botId, { post: true, delete: true })
  }

  /**
   * A watch serves while the wait goes on; a test ends it by changing the wait, so a poll returns after what it was given.
   * With `ended`, the test's condition is that the wait is over: the watch is let to end on its own, and to confirm the updates it
   * answered, which an abort before it does skips.
   */
  const serveUntil = async (done: () => Promise<boolean>, ended = false): Promise<void> => {
    const stop = new AbortController()
    const running = watch.look(stop.signal)
    for (let tried = 0; tried < 200; tried += 1) {
      if (await done()) break
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    await running
    if (ended) await watch.served()
    stop.abort()
    await watch.served()
  }

  const untilState =
    (botId: string, state: string): (() => Promise<boolean>) =>
    () =>
      stateOf(botId).then((connection) => connection?.state === state)

  it('connects a channel that the bot is added to by the link, with its picture and a copy of the token', async () => {
    channel(CHANNEL, { username: 'ann_news', photo: true })
    const userBotId = await ownBot()
    await start(BOT, userBotId)
    added(OWN)

    await serveUntil(untilState(BOT, CONNECTION_STATE.Connected), true)

    const connection = await stateOf(BOT)
    expect(connection).toMatchObject({
      state: CONNECTION_STATE.Connected,
      channel: { address: '@ann_news', title: 'Ann channel', photo: 'data:image/jpeg;base64,anBlZy1ieXRlcw==' }
    })
    const [destination] = await destinationsOf(BOT)
    expect(destination).toMatchObject({ channel: '@ann_news', network: 'telegram' })
    expect(await tokenOfDestination(BOT, destination?.id ?? '')).toBe(OWN)
    expect(await database.botSecret.findFirst()).toMatchObject({ telegramBotId: userBotId, botId: BOT })
    // The update that was answered is confirmed, so that a later wait does not hear it again
    expect(telegram.offsets.get(OWN)?.at(-1)).toBeGreaterThan(1)
    expect(logged.join()).not.toContain(OWN)
  })

  it('connects by the button: /start shows it, and the channel chosen or made there is connected', async () => {
    channel()
    await start(BOT, await ownBot())
    const request = await database.channelConnection.findUniqueOrThrow({ where: { botId: BOT } })
    telegram.push(OWN, {
      message: { date: seconds(), chat: { id: ANN_TG, type: 'private' }, from: { id: ANN_TG, language_code: 'uk' } }
    })
    telegram.push(OWN, {
      message: {
        date: seconds(),
        chat: { id: ANN_TG, type: 'private' },
        from: { id: ANN_TG },
        chat_shared: { request_id: request.requestId, chat_id: Number(CHANNEL) }
      }
    })

    await serveUntil(untilState(BOT, CONNECTION_STATE.Connected))

    expect(telegram.sent[0]).toMatchObject({
      chatId: String(ANN_TG),
      markup: {
        keyboard: [[{ request_chat: { chat_is_channel: true, request_id: request.requestId } }]]
      }
    })
    expect(telegram.sent.at(-1)).toMatchObject({ markup: { remove_keyboard: true } })
    expect((await destinationsOf(BOT))[0]?.channel).toBe(CHANNEL)
  })

  it('takes no word of another person, an old update, or a shared chat of another wait', async () => {
    channel()
    await start(BOT, await ownBot())
    added(OWN, CHANNEL, EVE_TG)
    now = new Date(at.getTime() - 60_000)
    added(OWN)
    now = at
    telegram.push(OWN, {
      message: {
        date: seconds(),
        chat: { id: ANN_TG, type: 'private' },
        from: { id: ANN_TG },
        chat_shared: { request_id: 999_999, chat_id: Number(CHANNEL) }
      }
    })
    telegram.push(OWN, {
      my_chat_member: {
        date: seconds(),
        chat: { id: -100999, type: 'supergroup' },
        from: { id: ANN_TG },
        new_chat_member: { status: 'administrator', can_post_messages: true, can_delete_messages: true }
      }
    })
    await serveUntil(() => Promise.resolve((telegram.offsets.get(OWN)?.length ?? 0) > 1))
    await database.channelConnection.update({ where: { botId: BOT }, data: { state: CONNECTION_STATE.Ended } })

    expect(await destinationsOf(BOT)).toEqual([])
  })

  it('names a missing right and goes on waiting until it is given', async () => {
    channel()
    await start(BOT, await ownBot())
    added(OWN, CHANNEL, ANN_TG, { post: false, delete: true })
    await serveUntil(() => stateOf(BOT).then((connection) => connection?.problem === CONNECTION_PROBLEM.NoPostRight))
    added(OWN, CHANNEL, ANN_TG, { post: true, delete: false })
    await serveUntil(() => stateOf(BOT).then((connection) => connection?.problem === CONNECTION_PROBLEM.NoDeleteRight))
    expect((await stateOf(BOT))?.state).toBe(CONNECTION_STATE.Waiting)
    added(OWN)
    await serveUntil(untilState(BOT, CONNECTION_STATE.Connected))
    expect((await stateOf(BOT))?.problem).toBeUndefined()
  })

  it('refuses the channel of another account without naming it', async () => {
    channel(CHANNEL, { username: 'taken_channel' }, 5000)
    telegram.chats.get(CHANNEL)?.rights.set(5000, { post: true, delete: true })
    const bobsBot = await ownBot(BOB)
    await start(BOBS, bobsBot, BOB)
    added(OWN, CHANNEL, BOB_TG)
    await serveUntil(() => stateOf(BOBS, BOB).then((c) => c?.state === CONNECTION_STATE.Connected))

    await start(BOT, await ownBot())
    added(OWN)
    await serveUntil(() => stateOf(BOT).then((connection) => connection?.problem === CONNECTION_PROBLEM.OtherUser))

    expect((await stateOf(BOT))?.state).toBe(CONNECTION_STATE.Waiting)
    expect(await destinationsOf(BOT)).toEqual([])
    expect(JSON.stringify(await stateOf(BOT))).not.toContain('Bobs')
  })

  it('warns of another bot of the user that posts there, and connects on their word', async () => {
    channel()
    const userBotId = await ownBot()
    await start(BOT, userBotId)
    added(OWN)
    await serveUntil(untilState(BOT, CONNECTION_STATE.Connected))

    await start(SECOND, userBotId)
    added(OWN)
    await serveUntil(untilState(SECOND, CONNECTION_STATE.Shared))
    expect(await stateOf(SECOND)).toMatchObject({ state: CONNECTION_STATE.Shared, sharedWith: ['News'] })
    expect(await destinationsOf(SECOND)).toEqual([])

    expect((await waits.confirm(owner(ANN), SECOND)).ok).toBe(true)
    await serve()

    expect((await stateOf(SECOND))?.state).toBe(CONNECTION_STATE.Connected)
    expect(await destinationsOf(SECOND)).toHaveLength(1)
    expect((await waits.confirm(owner(ANN), SECOND)).ok).toBe(false)
  })

  describe('a manager of the bot, which is the bot of another user (task I-233)', () => {
    const BOB_OWN = `7000:${'bob'.repeat(12)}`
    /** Bob the manager, acting on Ann's bot. */
    const managing = { ...owner(ANN), by: BOB, botAccess: BOT_ACCESS.Manager }

    beforeEach(async () => {
      telegram.add({ id: 7000, username: 'bob_own_bot', name: 'Bob own', token: BOB_OWN })
      await database.botGuest.create({
        data: { botId: BOT, userId: BOB, access: 'manager', grantedBy: ANN, createdAt: at, updatedAt: at }
      })
    })

    const bobsBot = (): Promise<string> => ownBot(BOB, BOB_OWN)
    /** The state of the wait as the manager reads it: the owner's view of it is none, a wait belongs to whoever began it. */
    const stateAsManager = async (): Promise<string | undefined> => {
      const answer = await waits.of(managing, BOT)
      return answer.ok ? answer.value.connection?.state : undefined
    }
    const problemAsManager = async (): Promise<string | undefined> => {
      const answer = await waits.of(managing, BOT)
      return answer.ok ? answer.value.connection?.problem : undefined
    }
    const startAs = async (userBotId: string): Promise<void> => {
      const started = await waits.start(managing, BOT, userBotId)
      if (!started.ok) throw new Error(started.error)
    }

    it("connects a channel with the manager's own Telegram bot and joined account, tells the owner, and keeps who gave the token", async () => {
      channel(CHANNEL, { username: 'bob_channel' }, 7000)
      await startAs(await bobsBot())
      // The owner's own Telegram account is no part of the wait: what it does is not heard
      added(BOB_OWN, CHANNEL, ANN_TG)
      added(BOB_OWN, CHANNEL, BOB_TG)
      await serveUntil(async () => (await stateAsManager()) === CONNECTION_STATE.Connected)

      const row = await database.channelConnection.findUniqueOrThrow({ where: { botId: BOT } })
      expect(row).toMatchObject({ userId: ANN, byUserId: BOB, telegramUserId: BigInt(BOB_TG) })
      const [destination] = await destinationsOf(BOT)
      expect(destination).toMatchObject({ channel: '@bob_channel' })
      expect(await tokenOfDestination(BOT, destination?.id ?? '')).toBe(BOB_OWN)
      // What the manager gave is the bot's alone: the copy of their Telegram bot's token does not follow their account
      expect(await database.botSecret.findFirst({ where: { botId: BOT } })).toMatchObject({ telegramBotId: null })
      expect(await database.botGift.findMany()).toMatchObject([
        { botId: BOT, kind: 'channel_token', ref: destination?.id, givenBy: BOB }
      ])
      expect(told).toMatchObject([
        { userId: ANN, notice: { params: { act: 'channel_added', botId: BOT, who: '?' } } },
        { userId: ANN, notice: { params: { act: 'token_given' } } }
      ])
      expect(logged.join() + JSON.stringify(told)).not.toContain(BOB_OWN)
    })

    it('keeps the wait that the owner began to the owner: a manager reads, confirms and cancels none of it', async () => {
      channel(CHANNEL, {}, 5000)
      await start(BOT, await ownBot())

      expect(await waits.of(managing, BOT)).toEqual({ ok: true, value: {} })
      expect(await waits.confirm(managing, BOT)).toEqual({ ok: false, error: 'not-found' })
      expect(await waits.cancel(managing, BOT)).toBe(false)
      expect((await stateOf(BOT))?.state).toBe(CONNECTION_STATE.Waiting)
      expect(await waits.cancel(owner(ANN), BOT)).toBe(true)
    })

    it('ends a wait when the owner ends the manager’s access, and connects nothing', async () => {
      channel(CHANNEL, {}, 7000)
      await startAs(await bobsBot())
      await database.botGuest.deleteMany({ where: { botId: BOT } })
      added(BOB_OWN, CHANNEL, BOB_TG)
      await serveUntil(async () => (await stateAsManager()) === CONNECTION_STATE.Ended, true)

      expect(await stateAsManager()).toBe(CONNECTION_STATE.Ended)
      expect(await destinationsOf(BOT)).toEqual([])
      expect(told).toEqual([])
    })

    it('refuses a channel that another bot of the owner posts to, as one of another account, and names no bot of theirs', async () => {
      channel(CHANNEL, { username: 'ann_news' }, 5000)
      telegram.chats.get(CHANNEL)?.rights.set(7000, { post: true, delete: true })
      await start(SECOND, await ownBot())
      added(OWN)
      await serveUntil(untilState(SECOND, CONNECTION_STATE.Connected))

      await startAs(await bobsBot())
      added(BOB_OWN, CHANNEL, BOB_TG)
      await serveUntil(async () => (await problemAsManager()) === CONNECTION_PROBLEM.OtherUser)

      expect(await destinationsOf(BOT)).toEqual([])
      expect(JSON.stringify(await waits.of(managing, BOT))).not.toContain('Sport')
    })

    it("lets them use a Telegram bot of the owner's that the bot uses, and no other of the owner's", async () => {
      channel(CHANNEL, { username: 'ann_news' }, 5000)
      const owners = await ownBot()
      const unused = await ownBot(ANN, MADE)
      await start(BOT, owners)
      added(OWN)
      await serveUntil(untilState(BOT, CONNECTION_STATE.Connected))

      const offered = await waits.usedOf(managing, BOT)
      expect(offered).toMatchObject({ ok: true, value: [{ id: owners, username: 'ann_news_bot', hint: '' }] })
      expect(JSON.stringify(offered)).not.toContain(unused)
      expect(await waits.start(managing, BOT, unused)).toEqual({ ok: false, error: 'not-found' })
      channel('-1007654321', { username: 'second_channel' }, 5000)
      expect((await waits.start(managing, BOT, owners)).ok).toBe(true)
      added(OWN, '-1007654321', BOB_TG)
      await serveUntil(async () => (await destinationsOf(BOT)).length === 2)

      expect(await destinationsOf(BOT)).toHaveLength(2)
      // The Telegram bot is the owner's, so the copy of its token follows it, and no gift is the manager's: the token is the owner's
      expect(await database.botSecret.count({ where: { botId: BOT, telegramBotId: owners } })).toBe(2)
      expect(await database.botGift.findMany({ select: { givenBy: true } })).toEqual([])
      expect(told).toMatchObject([{ notice: { params: { act: 'channel_added' } } }])
    })
  })

  it('gives the token to a destination that the bot has already', async () => {
    channel()
    await bots.update({ id: ANN }, BOT, {
      version: 1,
      configuration: {
        ...ownerConfiguration,
        destinations: [newDestination('old', CHANNEL)]
      }
    })
    await start(BOT, await ownBot())
    added(OWN)
    await serveUntil(untilState(BOT, CONNECTION_STATE.Connected))

    expect((await destinationsOf(BOT)).map(({ id }) => id)).toEqual(['old'])
    expect(await tokenOfDestination(BOT, 'old')).toBe(OWN)
  })

  it('ends a wait on a dead token and on a bot whose updates are taken elsewhere', async () => {
    const userBotId = await ownBot()
    const bot = stubBot(OWN)
    await start(BOT, userBotId)
    bot.refusal = 401
    await serve()
    expect(await stateOf(BOT)).toMatchObject({ state: 'ended', problem: CONNECTION_PROBLEM.TokenRefused })
    await start(BOT, userBotId)
    bot.refusal = 409
    await serve()
    expect(await stateOf(BOT)).toMatchObject({ state: 'ended', problem: CONNECTION_PROBLEM.BotBusy })
  })

  it('ends with the plan limit, and shows an unused wait as ended after its time', async () => {
    channel()
    await start(BOT, await ownBot())
    now = new Date(at.getTime() + 16 * 60_000)
    expect((await stateOf(BOT))?.state).toBe(CONNECTION_STATE.Ended)
    await serve()
    expect((await waits.confirm(owner(ANN), BOT)).ok).toBe(false)
    expect(await waits.cancel(owner(ANN), BOT)).toBe(true)
    expect(await stateOf(BOT)).toBeUndefined()
  })

  it('serves a Telegram bot for one wait at a time, the newest', async () => {
    const userBotId = await ownBot()
    await start(BOT, userBotId)
    await start(SECOND, userBotId)
    expect((await stateOf(BOT))?.state).toBe(CONNECTION_STATE.Ended)
    expect((await stateOf(SECOND))?.state).toBe(CONNECTION_STATE.Waiting)
  })

  it('ends a wait when its Telegram account is no longer the joined one of its user', async () => {
    channel()
    await start(BOT, await ownBot())
    await chats.join({ userId: BOB, chatId: String(ANN_TG), name: '@ann', joinedAt: at })
    added(OWN)

    await serve()

    expect((await stateOf(BOT))?.state).toBe(CONNECTION_STATE.Ended)
    expect(await destinationsOf(BOT)).toEqual([])
  })

  it('gives a token made anew and pasted to the channels of the old one, and keeps a managed bot managed', async () => {
    channel()
    const userBotId = await ownBot()
    await start(BOT, userBotId)
    added(OWN)
    await serveUntil(untilState(BOT, CONNECTION_STATE.Connected))
    const changed = `5000:${'two'.repeat(11)}`
    telegram.replaceToken(5000, changed)

    expect(await ownBot(ANN, changed)).toBe(userBotId)

    expect(await tokenOfDestination(BOT, (await destinationsOf(BOT))[0]?.id ?? '')).toBe(changed)
    await managed.made(String(ANN_TG), { id: '5000', username: 'ann_news_bot', name: 'Ann news' })
    const [record] = await userBots.list(ANN)
    if (record === undefined) throw new Error('no record')
    // A save that read the bot before it became a managed one
    await userBots.save({ ...record, kind: TELEGRAM_BOT_KIND.Own, ownerId: undefined })
    expect(await userBots.list(ANN)).toMatchObject([{ kind: TELEGRAM_BOT_KIND.Managed, ownerId: String(ANN_TG) }])
  })

  it('serves one wait for a Telegram bot that two users hold', async () => {
    await start(BOT, await ownBot())
    await start(BOBS, await ownBot(BOB), BOB)

    expect((await stateOf(BOT))?.state).toBe(CONNECTION_STATE.Ended)
    expect((await stateOf(BOBS, BOB))?.state).toBe(CONNECTION_STATE.Waiting)
  })

  it('refuses a wait without a joined Telegram account or of another user', async () => {
    const userBotId = await ownBot()
    expect(await waits.start(owner(BOB), BOBS, userBotId)).toMatchObject({ error: 'not-found' })
    expect(await waits.start(owner(ANN), BOBS, userBotId)).toMatchObject({ error: 'not-found' })
    await chats.leaveOfUser(ANN)
    expect(await waits.start(owner(ANN), BOT, userBotId)).toMatchObject({ error: 'not-joined' })
    expect(await list.list(ANN)).toMatchObject({ joined: false, manager: 'flow_service_bot' })
    // The service's bot refused by its last look: no bot is made by its link, and the user is told
    await database.serviceCheck.create({
      data: { target: 'telegram-bot', okAt: new Date(0), badAt: new Date(1), reason: 'refused' }
    })
    const down = await list.list(ANN)
    expect(down).toMatchObject({ joined: false, managerDown: true })
    expect(down).not.toHaveProperty('manager')
    await database.serviceCheck.delete({ where: { target: 'telegram-bot' } })
  })

  it("keeps a pasted token once Telegram answers it, encrypted, and never the service's bot's", async () => {
    expect(await list.add(ANN, `1:${'z'.repeat(35)}`)).toMatchObject({ error: 'refused' })
    expect(await list.add(ANN, MANAGER)).toMatchObject({ error: 'refused' })
    stubBot(OWN).refusal = 500
    expect(await list.add(ANN, OWN)).toMatchObject({ error: 'unavailable' })
    delete stubBot(OWN).refusal

    const id = await ownBot()
    await ownBot()

    expect(await list.list(ANN)).toMatchObject({
      joined: true,
      bots: [{ id, username: 'ann_news_bot', kind: TELEGRAM_BOT_KIND.Own, hint: `…${OWN.slice(-4)}` }]
    })
    const record = await database.userTelegramBot.findUniqueOrThrow({ where: { id } })
    expect(cipher.decrypt(record.record, userBotPlace(id))).toBe(OWN)
    expect(JSON.stringify(await list.list(ANN))).not.toContain(OWN)
  })

  it('keeps no more bots of a user than Telegram lets one person own', async () => {
    for (let index = 0; index < MAX_BOTS_OF_A_USER; index += 1) {
      const token = `${String(7000 + index)}:${'y'.repeat(35)}`
      telegram.add({ id: 7000 + index, username: `many_${String(index)}_bot`, name: 'Many', token })
      await ownBot(ANN, token)
    }
    expect(await list.add(ANN, OWN)).toMatchObject({ error: 'limit' })
  })

  it('keeps a managed bot made by the link, made twice, and reads its new token into the copies', async () => {
    channel(CHANNEL, {}, 6000)
    expect(await managed.made(String(ANN_TG), { id: '6000', username: 'ann_made_bot', name: 'Ann made' })).toBe('made')
    expect(await managed.made(String(ANN_TG), { id: '6000', username: 'ann_made_bot', name: 'Ann made' })).toBe(
      'updated'
    )
    const [bot] = (await list.list(ANN)).bots
    expect((await list.list(ANN)).bots).toHaveLength(1)
    expect(bot?.kind).toBe(TELEGRAM_BOT_KIND.Managed)
    await start(BOT, bot?.id ?? '')
    added(MADE)
    await serveUntil(untilState(BOT, CONNECTION_STATE.Connected))
    const destinationId = (await destinationsOf(BOT))[0]?.id ?? ''

    const changed = `6000:${'new'.repeat(11)}`
    telegram.replaceToken(6000, changed)
    await managed.made(String(ANN_TG), { id: '6000', username: 'ann_made_bot', name: 'Ann made' })

    expect(await tokenOfDestination(BOT, destinationId)).toBe(changed)
    expect((await list.list(ANN)).bots[0]?.hint).toBe(`…${changed.slice(-4)}`)
    const record = await database.botSecret.findFirstOrThrow()
    expect(cipher.decrypt(record.record, tokenPlace(BOT, destinationId))).toBe(changed)
    expect(logged.join()).not.toContain(changed)
  })

  it("keeps no one else's bot, and drops a bot whose owner changed", async () => {
    const made = { id: '6000', username: 'ann_made_bot', name: 'Ann made' }
    expect(await managed.made(String(EVE_TG), made)).toBe('ignored')
    expect(await database.userTelegramBot.count()).toBe(0)

    await managed.made(String(ANN_TG), made)
    // Its owner leaving the service's chat does not take the bot from them
    await chats.leaveOfUser(ANN)
    expect(await managed.made(String(ANN_TG), made)).toBe('updated')
    expect((await list.list(ANN)).bots).toHaveLength(1)

    expect(await managed.made(String(EVE_TG), made)).toBe('ignored')
    expect((await list.list(ANN)).bots).toHaveLength(0)
  })

  it('makes a pasted bot a managed one, and replaces every managed token when asked', async () => {
    await ownBot(ANN, MADE)
    await managed.made(String(ANN_TG), { id: '6000', username: 'ann_made_bot', name: 'Ann made' })
    const [bot] = (await list.list(ANN)).bots
    expect(bot?.kind).toBe(TELEGRAM_BOT_KIND.Managed)

    expect(await managed.replaceAll()).toEqual({ replaced: 1, failed: [] })

    expect((await list.list(ANN)).bots[0]?.hint).toBe('…xxxx')
    stubBot(MANAGER).refusal = 500
    expect(await managed.replaceAll()).toEqual({ replaced: 0, failed: ['ann_made_bot'] })
  })

  it('moves the records to the current key pair in a rotation', async () => {
    await ownBot()
    const rotated = new ManagedBots(
      userBots,
      chats,
      secrets,
      api,
      new FakeCipher('next'),
      MANAGER,
      clock,
      newId,
      log,
      () => Promise.resolve()
    )
    expect(await rotated.rotate('next', 10)).toBe(1)
    expect(await rotated.rotate('next', 10)).toBe(0)
  })

  it('goes with the account and is in its export, without a token', async () => {
    channel()
    const userBotId = await ownBot()
    await start(BOT, userBotId)

    const exported = await new PrismaDataExportReader(database).read(ANN, at)

    expect(exported.telegramBots).toEqual([
      expect.objectContaining({ username: 'ann_news_bot', kind: TELEGRAM_BOT_KIND.Own, hint: `…${OWN.slice(-4)}` })
    ])
    expect(JSON.stringify(exported)).not.toContain(OWN)
    await database.botVersion.deleteMany({ where: { bot: { userId: ANN } } })
    await database.channelConnection.deleteMany()
    await database.bot.deleteMany({ where: { userId: ANN } })
    await database.user.delete({ where: { id: ANN } })
    expect(await database.userTelegramBot.count()).toBe(0)
  })
})
