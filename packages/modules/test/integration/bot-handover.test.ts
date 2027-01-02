import { randomUUID } from 'node:crypto'
import { DESTINATION_MODE, NETWORK, PAUSE_REASON, type BotConfiguration } from '@quaerentor/contracts'
import type { JobQueue, Logger, Notice, Notifier } from '@quaerentor/kernel'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { botInvitationEmailQueue } from '@quaerentor/contracts'
import { InvitationMails } from '../../src/bot-invitations/application/invitation-mails.js'
import { createEmailCounts, createEmailLog, createEmailSwitches } from '../../src/notifications/index.js'
import type { Email, EmailSender } from '@quaerentor/kernel'
import { settingsUnchangedSince } from '../../src/bot-versions/index.js'
import { PrismaDestinationTokenRepository } from '../../src/bots/infrastructure/prisma-destination-token-repository.js'
import { PrismaRequestSecretRepository } from '../../src/bots/infrastructure/prisma-request-secret-repository.js'
import { PrismaDataExportReader } from '../../src/account-data/infrastructure/prisma-data-export-reader.js'
import { PrismaErasureStore } from '../../src/account-data/infrastructure/prisma-erasure-store.js'
import { GUEST_ACCESS } from '../../src/bot-access/index.js'
import { BotHandover, HANDOVER_REFUSAL } from '../../src/bot-invitations/application/bot-handover.js'
import { BotInvitations } from '../../src/bot-invitations/application/bot-invitations.js'
import { GuestRoom } from '../../src/bot-invitations/application/guest-room.js'
import { InvitationLinks } from '../../src/bot-invitations/application/invitation-links.js'
import { PrismaHandoverStore } from '../../src/bot-invitations/infrastructure/prisma-handover-store.js'
import { PrismaInvitationStore } from '../../src/bot-invitations/infrastructure/prisma-invitation-store.js'
import { BotGuests } from '../../src/bots/application/bot-guests.js'
import { PrismaBotGuestRepository } from '../../src/bots/infrastructure/prisma-bot-guest-repository.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import type { StoredBot } from '../../src/bots/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const READER_LINK = '00000000-0000-4000-8000-0000000000e1'
const START = new Date('2026-12-27T10:00:00Z')
const ANN = '00000000-0000-4000-8000-00000000000a'
const BEA = '00000000-0000-4000-8000-0000000000b0'
const CAL = '00000000-0000-4000-8000-0000000000c0'
const WIL = '00000000-0000-4000-8000-0000000000d0'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const SECRET = 'sealed-record'
const SITE = 'https://flow.test'

const silent: Logger = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

const template = ownerConfiguration.destinations[0]?.template as BotConfiguration['destinations'][number]['template']

/** The owner's settings with a channel and the personal digest, a topic with a fixed item and a second topic. */
const configuration: BotConfiguration = {
  ...ownerConfiguration,
  destinations: [
    { id: 'd1', network: NETWORK.Telegram, channel: '@evening', template, mode: DESTINATION_MODE.Live },
    { id: 'd2', network: NETWORK.Digest, channel: 'digest', template, mode: DESTINATION_MODE.Live }
  ]
}

const bot: StoredBot = {
  id: BOT,
  userId: ANN,
  name: 'Evening news',
  state: 'active',
  runnerGroup: 'default',
  version: 1,
  configuration,
  tokens: [],
  createdAt: START,
  updatedAt: START
}

describe('handing a bot over, in the database (task 22.6)', () => {
  let database: Database
  let drop: () => Promise<void>
  let now = START
  let guestLimit = 10
  let limit: { bots: number; topicsPerBot: number; fixedItemsPerBot: number } = {
    bots: 5,
    topicsPerBot: 10,
    fixedItemsPerBot: 10
  }
  let service: BotInvitations
  let store: PrismaInvitationStore
  let guests: BotGuests
  let told: { userId: string; notice: Notice }[]
  let synced: string[]
  let queued: unknown[]
  const clock = { now: (): Date => now }
  const owner = { id: ANN, language: 'en', timeZone: 'Europe/London' }
  const queue = {
    send: (_definition: unknown, payload: unknown) => {
      queued.push(payload)
      return Promise.resolve()
    }
  } as unknown as JobQueue
  const notifier: Notifier = {
    tell: (userId, notice) => {
      told.push({ userId, notice })
      return Promise.resolve()
    },
    tellAdmins: () => Promise.resolve(),
    raise: () => Promise.resolve(),
    end: () => Promise.resolve(),
    tellOngoing: () => Promise.resolve(),
    settle: () => Promise.resolve()
  }
  const limits = {
    limitsOf: () => Promise.resolve({ ...limit, guestsPerBot: guestLimit } as never)
  }

  const addUser = (id: string, email: string, name: string, access = 'active'): Promise<unknown> =>
    database.user.create({
      data: {
        id,
        email,
        name,
        language: 'en',
        timeZone: 'Europe/Kyiv',
        access,
        emailConfirmed: true,
        createdAt: START
      }
    })

  /** The offer to hand the bot over to an address, as the owner makes it. */
  const offer = async (
    email: string,
    keeps: 'manager' | 'editor' | 'viewer' | 'none' = 'none',
    from: { id: string; language: string; timeZone: string } = owner
  ): Promise<string> => {
    const made = await service.handOver(from, BOT, { email, keeps })
    if (typeof made === 'string') throw new Error(`not offered: ${made}`)
    return made.id
  }

  /** What the former owner had on the bot: tokens, keys, a connection, a draft, a digest, a run and a post that waits. */
  const stock = async (): Promise<void> => {
    const at = START
    await database.botSecret.create({
      data: {
        botId: BOT,
        destinationId: 'd1',
        record: SECRET,
        hint: '…wxyz',
        keyId: 'k1',
        createdAt: at,
        updatedAt: at
      }
    })
    await database.requestSecret.create({
      data: {
        botId: BOT,
        name: 'api',
        record: SECRET,
        hint: '…1234',
        keyId: 'k1',
        origins: ['https://api.example.com'],
        createdAt: at,
        updatedAt: at
      }
    })
    await database.botApiKey.create({
      data: { botId: BOT, provider: 'gemini', record: SECRET, hint: '…bkey', keyId: 'k1', createdAt: at, updatedAt: at }
    })
    const telegramBot = randomUUID()
    await database.userTelegramBot.create({
      data: {
        id: telegramBot,
        userId: ANN,
        telegramBotId: 123n,
        username: 'ann_bot',
        name: 'Ann',
        kind: 'own',
        record: SECRET,
        hint: '…tgtk',
        keyId: 'k1',
        createdAt: at,
        updatedAt: at
      }
    })
    await database.channelConnection.create({
      data: {
        botId: BOT,
        userId: ANN,
        userTelegramBotId: telegramBot,
        telegramUserId: 5n,
        state: 'waiting',
        requestId: 1,
        createdAt: at,
        expiresAt: new Date(at.getTime() + 600_000)
      }
    })
    await database.botDraft.create({
      data: { botId: BOT, baseVersion: 1, revision: 1, configuration: {}, createdAt: at, updatedAt: at }
    })
    await database.botGift.create({ data: { botId: BOT, kind: 'channel_token', ref: 'd1', givenBy: CAL, givenAt: at } })
    await database.readerLink.create({
      data: { id: READER_LINK, digest: 'digest', sealedCode: 'seal', botId: BOT, language: 'uk', createdAt: at }
    })
    await database.telegramReader.create({
      data: { telegramId: 5n, name: 'Pat', language: 'uk', state: 'active', stateAt: at, joinedAt: at }
    })
    await database.readerBot.create({ data: { telegramId: 5n, botId: BOT, addedAt: at } })
    await database.ongoingAlarm.create({ data: { name: `user:${ANN}:bot-token:${BOT}:d1`, since: at } })
    await database.ongoingAlarm.create({ data: { name: `user:${ANN}:runs-used-up`, since: at } })
  }

  const addRun = async (
    id: string,
    userId: string,
    state = 'published',
    extra: Record<string, unknown> = {}
  ): Promise<void> => {
    await database.run.create({
      data: {
        id,
        botId: BOT,
        userId,
        botVersion: 1,
        trigger: 'scheduled',
        state,
        stages: {},
        createdAt: START,
        updatedAt: START,
        ...extra
      }
    })
  }

  beforeAll(async () => {
    const test = await createTestDatabase('bot_handover')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaInvitationStore(database)
    guests = new BotGuests(new PrismaBotGuestRepository(database), clock.now)
    const links = new InvitationLinks(new FakeCipher(), SITE)
    const room = new GuestRoom(store, limits, notifier, clock, silent)
    const schedule = {
      syncSchedule: (_user: string, botId: string): Promise<void> => {
        synced.push(botId)
        return Promise.resolve()
      }
    }
    const handover = new BotHandover(
      new PrismaHandoverStore(database),
      limits,
      room,
      schedule,
      notifier,
      clock,
      randomUUID,
      silent
    )
    service = new BotInvitations(
      store,
      guests,
      limits,
      links,
      notifier,
      queue,
      clock,
      () => false,
      randomUUID,
      silent,
      handover
    )
  })

  beforeEach(async () => {
    now = START
    guestLimit = 10
    limit = { bots: 5, topicsPerBot: 10, fixedItemsPerBot: 10 }
    told = []
    synced = []
    queued = []
    for (const table of [
      database.botInvitation,
      database.botInvitationSend,
      database.botGift,
      database.readerBot,
      database.telegramReader,
      database.readerLink,
      database.botHandover,
      database.botGuest,
      database.ongoingAlarm,
      database.channelConnection,
      database.userTelegramBot,
      database.libraryUse,
      database.libraryEntry,
      database.delivery,
      database.writtenPost,
      database.run,
      database.botVersion,
      database.bot
    ]) {
      await (table as unknown as { deleteMany: () => Promise<unknown> }).deleteMany()
    }
    await database.accountDeletion.deleteMany()
    await database.user.deleteMany()
    await addUser(ANN, 'ann@example.com', 'Ann')
    await addUser(BEA, 'bea@example.com', 'Bea')
    await addUser(CAL, 'cal@example.com', 'Cal')
    await new PrismaBotRepository(database).create(bot, 10)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  describe('the offer', () => {
    it('is an invitation of the bot itself: the same answer for an address with an account and for one without, taking no room of the guests', async () => {
      guestLimit = 1
      await guests.grant(BOT, CAL, GUEST_ACCESS.Viewer, ANN)
      const withAccount = await service.handOver(owner, BOT, { email: 'bea@example.com', keeps: 'editor' })
      const without = await service.handOver(owner, BOT, { email: 'nobody@example.org', keeps: 'viewer' })

      expect(withAccount).toMatchObject({ access: 'owner', keeps: 'editor', email: 'bea@example.com' })
      expect(without).toMatchObject({ access: 'owner', keeps: 'viewer', email: 'nobody@example.org' })
      // The bot is full of guests by the plan, and the offer was made all the same; one offer waits, the later one took the place of the first
      expect(await database.botInvitation.count({ where: { botId: BOT } })).toBe(1)
      expect(queued).toHaveLength(2)
      expect(queued[0]).toEqual({ invitationId: (queued[0] as { invitationId: string }).invitationId, email: false })
    })

    it('refuses the owner’s own address, and counts among the invitations of the day', async () => {
      expect(await service.handOver(owner, BOT, { email: 'ANN@example.com', keeps: 'none' })).toBe('own-address')
      await service.handOver(owner, BOT, { email: 'bea@example.com', keeps: 'none' })
      expect(await database.botInvitationSend.count()).toBe(1)
    })

    it('does not count as a person that the bot is shared with, nor does it end an invitation of a guest to another address', async () => {
      guestLimit = 1
      await service.invite(owner, BOT, { email: 'cal@example.com', access: 'viewer' })
      await service.handOver(owner, BOT, { email: 'bea@example.com', keeps: 'none' })

      expect(await database.botInvitation.count({ where: { botId: BOT } })).toBe(2)
      // The guest's invitation is the one that fills the room: the offer is not counted
      expect(await service.invite(owner, BOT, { email: 'wil@example.com', access: 'viewer' })).toBe('no-room')
    })
  })

  describe('the email and the notice of the offer', () => {
    const sent: Email[] = []
    const sender: EmailSender = {
      provider: 'ses',
      delivers: true,
      send: (email) => {
        sent.push(email)
        return Promise.resolve({ messageId: `m${String(sent.length)}` })
      }
    }

    it('say that the owner offers the bot, that no token and no key goes with it, and tell the account of the address in the cabinet', async () => {
      sent.length = 0
      const links = new InvitationLinks(new FakeCipher(), SITE)
      const mails = new InvitationMails(
        store,
        links,
        notifier,
        sender,
        createEmailLog(database, clock),
        createEmailSwitches(database, clock),
        createEmailCounts(database, createEmailSwitches(database, clock), notifier, clock, silent, sender),
        silent
      )
      for (const [address, keeps] of [
        ['bea@example.com', 'viewer'],
        ['nobody@example.org', 'none']
      ] as const) {
        // A second offer takes the place of the first, so each one's job is done before the next is made
        await offer(address, keeps)
        await mails.send(botInvitationEmailQueue.parse({ ...(queued.at(-1) as object), email: true }))
      }

      expect(sent.map(({ to }) => to)).toEqual(['bea@example.com', 'nobody@example.org'])
      expect(sent[0]?.text).toContain('“Evening news”')
      expect(sent[0]?.text).toContain('No token and no key goes with it')
      expect(sent[0]?.subject).toContain('An offer to take over a bot')
      // The person with an account is told in the cabinet, in the words of an offer of the bot; the address with none is told nothing
      expect(
        told.map(({ userId, notice }) => [userId, notice.kind, (notice.params as { access: string }).access])
      ).toEqual([[BEA, NOTIFICATION_KIND.BotInvitation, 'owner']])
    })
  })

  describe('the accept', () => {
    it('gives the bot to the new owner with everything that is the bot’s, paused, and nothing of the former owner’s secrets', async () => {
      await stock()
      await addRun('00000000-0000-4000-8000-000000000a01', ANN)
      await database.item.deleteMany()
      // A topic that the former owner's plan left out (17.9) goes back to the bot with the new owner, whose plan the bot has to fit
      await database.planRest.create({ data: { botId: BOT, kind: 'topic', ref: 't2', since: new Date() } })
      const id = await offer('bea@example.com', 'editor')

      const accepted = await service.accept(BEA, id)

      expect(accepted).toEqual({ botId: BOT, access: 'owner' })
      expect(await database.planRest.count({ where: { botId: BOT } })).toBe(0)
      const stored = await database.bot.findUniqueOrThrow({ where: { id: BOT } })
      expect(stored).toMatchObject({ userId: BEA, state: 'paused', pauseReason: PAUSE_REASON.Handover })
      // No secret is left: the tokens of the channels, the keys of the data requests with their origins, the bot's own keys, the connection and the draft
      expect(await database.botSecret.count({ where: { botId: BOT } })).toBe(0)
      expect(await database.requestSecret.count({ where: { botId: BOT } })).toBe(0)
      expect(await database.botApiKey.count({ where: { botId: BOT } })).toBe(0)
      expect(await database.botGift.count({ where: { botId: BOT } })).toBe(0)
      // The readers stay behind, and the old link lets no one in
      expect(await database.readerBot.count({ where: { botId: BOT } })).toBe(0)
      expect(await database.telegramReader.count({ where: { telegramId: 5n } })).toBe(1)
      expect((await database.readerLink.findUniqueOrThrow({ where: { id: READER_LINK } })).cancelledAt).not.toBeNull()
      expect(await database.channelConnection.count({ where: { botId: BOT } })).toBe(0)
      expect(await database.botDraft.count({ where: { botId: BOT } })).toBe(0)
      // The alarms of the bot are over for the former owner, those of the account stay
      expect((await database.ongoingAlarm.findMany()).map(({ name }) => name)).toEqual([`user:${ANN}:runs-used-up`])
      // The personal digest is out of the settings, as a version of the service's own; the channel stays, without its token
      expect(stored.version).toBe(2)
      const newest = await database.botVersion.findUniqueOrThrow({
        where: { botId_version: { botId: BOT, version: 2 } }
      })
      expect(newest).toMatchObject({ author: 'service', authorUserId: null })
      expect((newest.configuration as { destinations: { id: string }[] }).destinations.map(({ id }) => id)).toEqual([
        'd1'
      ])
      // The versions and the runs go with the bot
      expect(await database.botVersion.count({ where: { botId: BOT } })).toBe(2)
      expect(await database.run.count({ where: { botId: BOT } })).toBe(1)
      // The schedule is mirrored, and the handover is kept with the bot
      expect(synced).toEqual([BOT])
      expect(await database.botHandover.findMany()).toMatchObject([
        { botId: BOT, fromUserId: ANN, toUserId: BEA, keeps: 'editor' }
      ])
    })

    it('writes the version that takes the digest out as a change of the settings, so that a page left open cannot save it back', async () => {
      await service.accept(BEA, await offer('bea@example.com'))

      const newest = await database.botVersion.findUniqueOrThrow({
        where: { botId_version: { botId: BOT, version: 2 } }
      })
      expect(newest.changes).toContain('settings')
      expect(await settingsUnchangedSince(database, BOT, 1, 2)).toBe(false)
    })

    it('takes the bot out of the library as its owner does: the snapshots go and the review starts again', async () => {
      await database.botProfile.create({
        data: {
          botId: BOT,
          published: true,
          publishedAt: START,
          review: 'approved',
          reviewedAt: START,
          createdAt: START,
          updatedAt: START
        }
      })
      await database.botSnapshot.create({
        data: {
          id: randomUUID(),
          botId: BOT,
          status: 'public',
          number: 1,
          madeAt: START,
          botVersion: 1,
          fingerprint: 'f'
        }
      })

      await service.accept(BEA, await offer('bea@example.com'))

      expect(await database.botSnapshot.count({ where: { botId: BOT } })).toBe(0)
      expect(await database.botProfile.findUniqueOrThrow({ where: { botId: BOT } })).toMatchObject({
        published: false,
        review: 'none'
      })
    })

    it('writes no token or key of the former owner into the bot after it was handed over, and brings no deleted copy back', async () => {
      await stock()
      await service.accept(BEA, await offer('bea@example.com'))
      const at = START
      const tokens = new PrismaDestinationTokenRepository(database)
      const secrets = new PrismaRequestSecretRepository(database)

      expect(
        await tokens.save({ botId: BOT, ownerId: ANN, destinationId: 'd1', record: 'x', hint: '…x', keyId: 'k', at })
      ).toBe(false)
      expect(
        await secrets.save({
          botId: BOT,
          ownerId: ANN,
          name: 'api',
          record: 'x',
          hint: '…x',
          keyId: 'k',
          origins: [],
          at
        })
      ).toBe(false)
      expect(
        await tokens.save({
          botId: BOT,
          destinationId: 'd1',
          record: 'x',
          hint: '…x',
          keyId: 'k',
          at,
          telegramBotId: randomUUID()
        })
      ).toBe(false)
      expect(await database.botSecret.count({ where: { botId: BOT } })).toBe(0)
      expect(await database.requestSecret.count({ where: { botId: BOT } })).toBe(0)
      // The new owner gives theirs
      expect(
        await tokens.save({ botId: BOT, ownerId: BEA, destinationId: 'd1', record: 'y', hint: '…y', keyId: 'k', at })
      ).toBe(true)
    })

    it('lets the former owner stay as an editor, a viewer or not at all, and the new owner be no guest of their own bot', async () => {
      for (const keeps of ['manager', 'editor', 'viewer', 'none'] as const) {
        await database.botGuest.deleteMany()
        await database.bot.update({ where: { id: BOT }, data: { userId: ANN, state: 'active', pauseReason: null } })
        await database.botGuest.create({
          data: { botId: BOT, userId: BEA, access: 'viewer', createdAt: START, updatedAt: START }
        })
        const id = await offer('bea@example.com', keeps)

        expect(await service.accept(BEA, id)).toEqual({ botId: BOT, access: 'owner' })

        const rows = await database.botGuest.findMany({ where: { botId: BOT } })
        expect(rows.map(({ userId, access }) => ({ userId, access }))).toEqual(
          keeps === 'none' ? [] : [{ userId: ANN, access: keeps }]
        )
        expect((await guests.standingOf(BEA, BOT))?.access).toBe('owner')
        expect((await guests.standingOf(ANN, BOT))?.access ?? 'none').toBe(keeps)
      }
    })

    it('tells both, and the guests that the owner changed, and the owner is told nothing of a refusal', async () => {
      await guests.grant(BOT, CAL, GUEST_ACCESS.Viewer, ANN)
      const id = await offer('bea@example.com', 'none')

      await service.accept(BEA, id)

      const byUser = (userId: string): Notice[] =>
        told.filter((one) => one.userId === userId).map(({ notice }) => notice)
      expect(byUser(ANN)).toMatchObject([
        {
          kind: NOTIFICATION_KIND.BotInvitationAnswered,
          params: { answer: 'accepted', access: 'owner', who: 'Bea', botId: BOT }
        }
      ])
      expect(byUser(BEA)).toMatchObject([{ kind: NOTIFICATION_KIND.BotAccessChanged, params: { change: 'owner' } }])
      expect(byUser(CAL)).toMatchObject([
        { kind: NOTIFICATION_KIND.BotAccessChanged, params: { change: 'new_owner', who: 'Bea' } }
      ])
    })

    it('is refused for another account, and for an offer that was taken back', async () => {
      const id = await offer('bea@example.com')

      expect(await service.accept(CAL, id)).toBeNull()
      expect(await service.withdraw(BOT, id)).toBe(true)
      expect(await service.accept(BEA, id)).toBeNull()
      expect((await database.bot.findUniqueOrThrow({ where: { id: BOT } })).userId).toBe(ANN)
    })

    it('ends the invitations that wait, to any address, and takes the bot out of the library', async () => {
      await service.invite(owner, BOT, { email: 'cal@example.com', access: 'viewer' })
      await database.botProfile.create({
        data: { botId: BOT, published: true, publishedAt: START, createdAt: START, updatedAt: START }
      })
      const id = await offer('bea@example.com')

      await service.accept(BEA, id)

      expect(await database.botInvitation.count()).toBe(0)
      expect((await database.botProfile.findUniqueOrThrow({ where: { botId: BOT } })).published).toBe(false)
    })

    it('puts the guests above the new plan’s number to rest, the former owner who stays among the first', async () => {
      guestLimit = 1
      await database.botGuest.create({
        data: { botId: BOT, userId: CAL, access: 'viewer', createdAt: START, updatedAt: START }
      })
      const id = await offer('bea@example.com', 'editor')
      now = new Date(START.getTime() + 1000)

      await service.accept(BEA, id)

      const rows = await database.botGuest.findMany({ where: { botId: BOT }, orderBy: { createdAt: 'asc' } })
      expect(rows.map(({ userId, restsSince }) => [userId, restsSince !== null])).toEqual([
        [CAL, false],
        [ANN, true]
      ])
    })

    it('moves the posts that wait for review to the new owner, and the notices of an old run follow the bot', async () => {
      const runId = '00000000-0000-4000-8000-000000000a02'
      await addRun(runId, ANN, 'published')
      await database.runReview.create({
        data: {
          runId,
          userId: ANN,
          state: 'waiting',
          expiresAt: null,
          waitHours: 24,
          atEnd: 'drop',
          createdAt: START
        }
      })
      const id = await offer('bea@example.com')

      await service.accept(BEA, id)

      expect((await database.runReview.findUniqueOrThrow({ where: { runId } })).userId).toBe(BEA)
      // The run stays counted to the former owner, who made it; the runs' reads name the bot's user now
      expect((await database.run.findUniqueOrThrow({ where: { id: runId } })).userId).toBe(ANN)
      expect((await new PrismaRunRepository(database).find(runId))?.userId).toBe(BEA)
    })
  })

  describe('the refusals', () => {
    it('refuses while a run of the bot works, and the offer waits to be accepted later', async () => {
      await addRun('00000000-0000-4000-8000-000000000a03', ANN, 'writing')
      const id = await offer('bea@example.com')

      expect(await service.accept(BEA, id)).toEqual({ refused: HANDOVER_REFUSAL.Busy })
      expect((await database.bot.findUniqueOrThrow({ where: { id: BOT } })).userId).toBe(ANN)
      expect(await database.botInvitation.count({ where: { id } })).toBe(1)

      await database.run.updateMany({ data: { state: 'published' } })
      expect(await service.accept(BEA, id)).toEqual({ botId: BOT, access: 'owner' })
    })

    it('refuses while a resend or a clearing of the posts works: a delivery that is still pending', async () => {
      const runId = '00000000-0000-4000-8000-000000000a04'
      await addRun(runId, ANN)
      await database.delivery.create({
        data: {
          runId,
          destinationId: 'd1',
          botId: BOT,
          chat: '@evening',
          messages: [],
          state: 'pending',
          createdAt: START,
          updatedAt: START
        }
      })
      const id = await offer('bea@example.com')

      expect(await service.accept(BEA, id)).toEqual({ refused: HANDOVER_REFUSAL.Busy })

      // One that was pending long ago is a leftover, not work
      now = new Date(START.getTime() + 2 * 3_600_000)
      await database.delivery.updateMany({ data: { updatedAt: START } })
      expect(await service.accept(BEA, id)).toEqual({ botId: BOT, access: 'owner' })
    })

    it('refuses a bot that does not fit the new owner’s plan, with what does not fit, and changes nothing', async () => {
      limit = { bots: 1, topicsPerBot: 0, fixedItemsPerBot: 0 }
      await new PrismaBotRepository(database).create({ ...bot, id: randomUUID(), userId: BEA, name: 'Bea’s own' }, 10)
      const id = await offer('bea@example.com')
      await stock()

      const refused = await service.accept(BEA, id)

      expect(refused).toMatchObject({ refused: HANDOVER_REFUSAL.DoesNotFit })
      expect((refused as unknown as { limits: string[] }).limits).toEqual(
        expect.arrayContaining(['bots', 'topicsPerBot'])
      )
      // Nothing was changed: the bot, its secrets and the offer are as they were
      expect((await database.bot.findUniqueOrThrow({ where: { id: BOT } })).userId).toBe(ANN)
      expect(await database.botSecret.count({ where: { botId: BOT } })).toBe(1)
      expect(await database.botInvitation.count({ where: { id } })).toBe(1)
      expect(await database.botHandover.count()).toBe(0)
      expect(synced).toEqual([])
    })

    it('ends an offer whose maker no longer owns the bot, or whose bot is deleted', async () => {
      const id = await offer('bea@example.com')
      await database.bot.update({ where: { id: BOT }, data: { userId: CAL } })

      expect(await service.accept(BEA, id)).toBeNull()
      expect(await database.botInvitation.count()).toBe(0)
    })

    it('hands the bot over once when two accepts come at the same time', async () => {
      await addUser(WIL, 'wil@example.com', 'Wil')
      const first = await offer('bea@example.com')
      // A second offer takes the first's place: only one waits, and two accepts of it hand the bot over once
      const answers = await Promise.all([service.accept(BEA, first), service.accept(BEA, first)])

      expect(answers.filter((answer) => answer !== null)).toHaveLength(1)
      expect(await database.botHandover.count()).toBe(1)
      expect(await database.botVersion.count({ where: { botId: BOT } })).toBe(2)
    })
  })

  describe('the private sources of the former owner', () => {
    const entry = (extra: Record<string, unknown>): Record<string, unknown> & { id: string } => ({
      id: randomUUID(),
      kind: 'feed',
      name: 'A feed',
      visibility: 'private',
      addedBy: ANN,
      createdAt: START,
      updatedAt: START,
      ...extra
    })

    it('are copied with an outlet’s own private feed, once for a source that two bots of the owner use, and the new owner’s own copy is used when there is one', async () => {
      const feed = entry({ address: 'https://private.example.com/feed', tags: { country: 'UA' } })
      const outlet = entry({ kind: 'outlet', address: 'private.example.com', feedId: feed.id })
      const same = entry({ address: 'https://same.example.com/feed', addedBy: ANN })
      const theirs = entry({ address: 'https://same.example.com/feed', addedBy: BEA })
      const publicFeed = { ...entry({ address: 'https://public.example.com/feed', visibility: 'approved' }) }
      const withPublicFeed = entry({ kind: 'outlet', address: 'public.example.com', feedId: publicFeed.id })
      for (const data of [feed, outlet, same, theirs, publicFeed, withPublicFeed]) {
        await database.libraryEntry.create({ data: data as never })
      }
      for (const entryId of [feed.id, outlet.id, same.id, withPublicFeed.id]) {
        await database.libraryUse.create({ data: { entryId, botId: BOT, private: true, createdAt: START } })
      }

      await service.accept(BEA, await offer('bea@example.com'))

      const uses = await database.libraryUse.findMany({ where: { botId: BOT }, include: { entry: true } })
      expect(uses).toHaveLength(4)
      expect(uses.every(({ entry: used }) => used.addedBy === BEA || used.id === publicFeed.id)).toBe(true)
      expect(uses.find(({ entryId }) => entryId === theirs.id)).toBeDefined()
      const copiedOutlet = uses.find(
        ({ entry: used }) => used.kind === 'outlet' && used.address === 'private.example.com'
      )
      const copiedFeed = await database.libraryEntry.findUniqueOrThrow({
        where: { id: copiedOutlet?.entry.feedId ?? '' }
      })
      expect(copiedFeed).toMatchObject({ addedBy: BEA, address: 'https://private.example.com/feed' })
      // The public feed of an outlet is not the former owner's to move
      expect(uses.find(({ entry: used }) => used.address === 'public.example.com')?.entry.feedId).toBe(publicFeed.id)
      // The former owner's own entries stay theirs
      expect(await database.libraryEntry.count({ where: { id: { in: [feed.id, outlet.id] }, addedBy: ANN } })).toBe(2)
    })

    it('are copied once for a source that two uses name', async () => {
      const shared = entry({ address: 'https://shared.example.com/feed' })
      const outletOfShared = entry({ kind: 'outlet', address: 'shared.example.com', feedId: shared.id })
      for (const data of [shared, outletOfShared]) await database.libraryEntry.create({ data: data as never })
      for (const entryId of [shared.id, outletOfShared.id]) {
        await database.libraryUse.create({ data: { entryId, botId: BOT, private: true, createdAt: START } })
      }

      await service.accept(BEA, await offer('bea@example.com'))

      expect(await database.libraryEntry.count({ where: { addedBy: BEA } })).toBe(2)
    })
  })

  describe('the edges of the store', () => {
    it('ends an offer that is not there, or is not one of the bot itself, and reads settings that cannot be read as having none', async () => {
      const store = new PrismaHandoverStore(database)
      const request = (invitationId: string): Parameters<PrismaHandoverStore['handOver']>[0] => ({
        invitationId,
        newOwnerId: BEA,
        at: START,
        recordId: randomUUID(),
        limits: limit
      })
      const guest = await service.invite(owner, BOT, { email: 'cal@example.com', access: 'viewer' })
      expect((await store.handOver(request(randomUUID()))).kind).toBe('ended')
      expect((await store.handOver(request(typeof guest === 'string' ? '' : guest.id))).kind).toBe('ended')

      // An offer with nothing said of what the owner stays as, and settings that are an empty document: no digest, no topic, no access kept
      await database.botVersion.update({
        where: { botId_version: { botId: BOT, version: 1 } },
        data: { configuration: {} }
      })
      const id = randomUUID()
      await database.botInvitation.create({
        data: {
          id,
          botId: BOT,
          invitedBy: ANN,
          email: 'bea@example.com',
          access: 'owner',
          createdAt: START,
          expiresAt: new Date(START.getTime() + 86_400_000)
        }
      })

      expect((await store.handOver(request(id))).kind).toBe('done')
      expect(await database.botHandover.findMany()).toMatchObject([{ keeps: 'none' }])
      expect((await database.bot.findUniqueOrThrow({ where: { id: BOT } })).version).toBe(1)

      // A bot that has no version row at all has none of its settings to fit
      await database.botVersion.deleteMany({ where: { botId: BOT } })
      await database.bot.update({ where: { id: BOT }, data: { userId: ANN } })
      const again = randomUUID()
      await database.botInvitation.create({
        data: {
          id: again,
          botId: BOT,
          invitedBy: ANN,
          email: 'bea@example.com',
          access: 'owner',
          keeps: 'viewer',
          createdAt: START,
          expiresAt: new Date(START.getTime() + 86_400_000)
        }
      })
      expect((await store.handOver(request(again))).kind).toBe('done')
    })
  })

  describe('the export of the handover', () => {
    it('names the bot, the time, the role of the person and what the former owner stayed as, and no address', async () => {
      await service.accept(BEA, await offer('bea@example.com', 'viewer'))
      const reader = new PrismaDataExportReader(database)

      const former = await reader.read(ANN, START)
      const taker = await reader.read(BEA, START)

      expect(former.botHandovers).toEqual([
        { botId: BOT, at: START.toISOString(), role: 'former_owner', formerOwnerStayedAs: 'viewer' }
      ])
      expect(taker.botHandovers).toEqual([
        { botId: BOT, at: START.toISOString(), role: 'new_owner', formerOwnerStayedAs: 'viewer' }
      ])
      expect(JSON.stringify(former.botHandovers)).not.toContain('@')
      await database.botHandover.updateMany({ data: { keeps: 'something' } })
      expect((await reader.read(ANN, START)).botHandovers?.[0]?.formerOwnerStayedAs).toBe('none')
      await database.botHandover.deleteMany()
      expect((await reader.read(ANN, START)).botHandovers).toBeUndefined()
    })
  })

  describe('an invitation of the former owner that waited for its turn', () => {
    it('makes no invitation and no guest of the bot of another owner', async () => {
      const invitation = await offer('cal@example.com')
      await database.botInvitation.deleteMany()
      const made = await service.invite(owner, BOT, { email: 'cal@example.com', access: 'viewer' })
      expect(typeof made === 'string').toBe(false)
      const waiting = await database.botInvitation.findFirstOrThrow()
      await database.bot.update({ where: { id: BOT }, data: { userId: BEA } })

      expect(await service.invite(owner, BOT, { email: 'dan@example.com', access: 'viewer' })).toBe('not-owner')
      expect(await service.accept(CAL, waiting.id)).toBeNull()
      expect(await database.botGuest.count()).toBe(0)
      expect(invitation).toBeDefined()
    })
  })

  describe('the places that look for a thing by the bot’s owner', () => {
    it('counts the bot to the new owner and not to the former one', async () => {
      const id = await offer('bea@example.com')
      await service.accept(BEA, id)

      expect(await database.bot.count({ where: { userId: ANN, deletedAt: null } })).toBe(0)
      expect(await database.bot.count({ where: { userId: BEA, deletedAt: null } })).toBe(1)
      expect((await store.guestCounts(BEA)).size).toBe(0)
    })

    it('does not list a bot whose access rests under "shared with you", and does not count its guest', async () => {
      await guests.grant(BOT, CAL, GUEST_ACCESS.Viewer, ANN)
      expect((await store.sharedWith(CAL)).map(({ id }) => id)).toEqual([BOT])
      expect((await store.guestCounts(ANN)).get(BOT)).toBe(1)

      await store.markResting(BOT, CAL, START)

      expect(await store.sharedWith(CAL)).toEqual([])
      expect((await store.guestCounts(ANN)).get(BOT)).toBeUndefined()
      expect((await store.sharingOf(BOT))?.guests).toBe(0)
      await store.markRoom(BOT, CAL)
      expect((await store.sharedWith(CAL)).map(({ id }) => id)).toEqual([BOT])
    })
  })

  describe('the erasure of the former owner afterwards', () => {
    const erase = async (userId: string): Promise<boolean> => {
      await database.accountDeletion.create({
        data: { userId, requestedAt: START, eraseAt: new Date(START.getTime() + 1000) }
      })
      return new PrismaErasureStore(database).erase(userId, new Date(START.getTime() + 2000))
    }

    it('leaves the bot whole: its runs, posts, versions and private sources, counted to the new owner', async () => {
      const runId = '00000000-0000-4000-8000-000000000a05'
      await addRun(runId, ANN)
      await database.writtenPost.create({
        data: { runId, destinationId: 'd1', botId: BOT, blocks: [], createdAt: START }
      })
      const entry = randomUUID()
      await database.libraryEntry.create({
        data: {
          id: entry,
          kind: 'feed',
          address: 'https://private.example.com/feed',
          name: 'Private feed',
          visibility: 'private',
          addedBy: ANN,
          createdAt: START,
          updatedAt: START
        }
      })
      await database.libraryUse.create({ data: { entryId: entry, botId: BOT, private: true, createdAt: START } })
      await service.accept(BEA, await offer('bea@example.com', 'editor'))
      // The former owner has another bot, which keeps the entry they own
      const other = randomUUID()
      await new PrismaBotRepository(database).create({ ...bot, id: other, name: 'Ann’s other' }, 10)
      await database.libraryUse.create({ data: { entryId: entry, botId: other, private: true, createdAt: START } })

      expect(await erase(ANN)).toBe(true)

      expect(await database.bot.findUnique({ where: { id: BOT } })).toMatchObject({ userId: BEA })
      expect(await database.run.findUnique({ where: { id: runId } })).toMatchObject({ userId: BEA })
      expect(await database.writtenPost.count({ where: { botId: BOT } })).toBe(1)
      expect(await database.botVersion.count({ where: { botId: BOT } })).toBe(2)
      // The bot's private source is the new owner's copy now, and still there
      const uses = await database.libraryUse.findMany({ where: { botId: BOT }, include: { entry: true } })
      expect(uses).toHaveLength(1)
      expect(uses[0]?.entry).toMatchObject({ addedBy: BEA, address: 'https://private.example.com/feed' })
      // The guest row of the erased account is gone, and the handover record keeps no id of it
      expect(await database.botGuest.count({ where: { botId: BOT } })).toBe(0)
      expect(await database.botHandover.findMany()).toMatchObject([{ botId: BOT, fromUserId: null, toUserId: BEA }])
      expect(await database.bot.count({ where: { id: other } })).toBe(0)
    })

    it('leaves the runs the former owner made on a bot that is not theirs counted to its owner, so that the account can go', async () => {
      await addRun('00000000-0000-4000-8000-000000000a06', ANN)
      await service.accept(BEA, await offer('bea@example.com'))

      expect(await erase(ANN)).toBe(true)

      expect(await database.run.count({ where: { botId: BOT, userId: BEA } })).toBe(1)
    })

    it('moves the reviews of the posts, and takes the name of the erased user from the decisions', async () => {
      const runId = '00000000-0000-4000-8000-000000000a08'
      await addRun(runId, ANN)
      await database.runReview.create({
        data: {
          runId,
          userId: ANN,
          state: 'published',
          waitHours: 24,
          atEnd: 'drop',
          decidedBy: ANN,
          decidedAt: START,
          createdAt: START
        }
      })
      await service.accept(BEA, await offer('bea@example.com'))

      expect(await erase(ANN)).toBe(true)

      expect(await database.runReview.findUniqueOrThrow({ where: { runId } })).toMatchObject({
        userId: BEA,
        decidedBy: null
      })
    })

    it('does not take the runs of a bot that was handed to the erased user from the bot', async () => {
      await addRun('00000000-0000-4000-8000-000000000a07', ANN)
      await service.accept(BEA, await offer('bea@example.com'))

      expect(await erase(BEA)).toBe(true)

      // The bot of the erased account is erased with its runs, whoever they were counted to
      expect(await database.bot.count({ where: { id: BOT } })).toBe(0)
      expect(await database.run.count({ where: { botId: BOT } })).toBe(0)
    })
  })
})
