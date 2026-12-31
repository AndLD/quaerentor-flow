import { randomUUID } from 'node:crypto'
import { NotFoundException } from '@nestjs/common'
import { jest } from '@jest/globals'

import {
  ADMIN_BOTS_LIBRARY_SHOW,
  ADMIN_BOTS_LIBRARY_SORT,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type BotConfiguration,
  PERMISSION
} from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { auditedOf, requiredOf } from '../../src/access/index.js'
import { LandingLists } from '../../src/bots-library/application/landing-lists.js'
import { LibraryAdmin } from '../../src/bots-library/application/library-admin.js'
import type { LibraryAdminStore } from '../../src/bots-library/application/library-admin-store.js'
import { ReviewRules } from '../../src/bots-library/application/review-rules.js'
import { PrismaLandingListsStore } from '../../src/bots-library/infrastructure/prisma-landing-lists-store.js'
import { PrismaReviewSettingsStore } from '../../src/bots-library/infrastructure/prisma-review-settings-store.js'
import { PrismaLibraryAdminStore } from '../../src/bots-library/infrastructure/prisma-library-admin-store.js'
import { PrismaLibraryCounts } from '../../src/bots-library/infrastructure/prisma-library-counts.js'
import { LibraryAdminController } from '../../src/bots-library/interfaces/library-admin.controller.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import type { StoredBot } from '../../src/bots/index.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { seedSnapshot } from '../support/snapshots.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

// The admin's bots library (task 25.7), over the store: what the list finds in each state and order, what each act writes, who is told, and the
// controller's guards and log entries.

const NO_PREVIEW = { reviewOf: () => Promise.resolve(null), follow: () => Promise.resolve() }
const NO_LOG = { warn: () => undefined }
const NO_IMAGES = { discardUnused: () => Promise.resolve() }
const NO_TAGS = { all: () => Promise.resolve([]), tagsOf: () => Promise.resolve([]) }
const NO_PLAN = { hasPaidPlan: () => Promise.resolve(false) }

const day = (date: number, hour = 10): Date => new Date(Date.UTC(2026, 11, date, hour))
const at = day(20)
const [ANN, BOB, CAT] = [randomUUID(), randomUUID(), randomUUID()]

describe('the bots library in the admin area, in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: PrismaBotRepository
  let notifier: RecordingNotifier
  let now = at
  let admin: LibraryAdmin
  let landing: LandingLists
  let controller: LibraryAdminController

  async function publish(
    userId: string,
    name: string,
    settings: Partial<BotConfiguration> = {},
    profile: { published?: boolean; publishedAt?: Date; review?: string; anonymous?: boolean } = {}
  ): Promise<string> {
    const id = randomUUID()
    const stored: StoredBot = {
      id,
      userId,
      name,
      state: 'active',
      runnerGroup: 'default',
      version: 1,
      configuration: { ...ownerConfiguration, ...settings },
      tokens: [],
      createdAt: at,
      updatedAt: at
    }
    await bots.create(stored, 100)
    await database.botProfile.create({
      data: {
        botId: id,
        published: profile.published ?? true,
        publishedAt: profile.publishedAt ?? at,
        anonymous: profile.anonymous ?? false,
        review: profile.review ?? 'none',
        createdAt: at,
        updatedAt: at
      }
    })
    if ((profile.published ?? true) && (profile.review ?? 'none') !== 'waiting')
      await seedSnapshot(database, id, { at })
    return id
  }

  /** Puts a bot at the end of the list of a language, or takes it out (the lists of the landing page, I-234); the refusal if the lists do not take it. */
  async function markForLanding(botId: string, on = true, language: 'uk' | 'en' = 'uk'): Promise<{ ok: boolean }> {
    const list = (await landing.state()).lists.find((one) => one.language === language)
    const others = list?.bots.map(({ botId: id }) => id).filter((id) => id !== botId) ?? []
    return landing.save(language, { version: list?.version ?? 0, bots: on ? [...others, botId] : others })
  }

  const names = async (search: Parameters<LibraryAdmin['search']>[0] = {}): Promise<string[]> =>
    (await admin.search(search)).bots.map(({ name }) => name)

  beforeAll(async () => {
    const test = await createTestDatabase('bots_library_admin')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    bots = new PrismaBotRepository(database)
  })

  beforeEach(async () => {
    await database.botLike.deleteMany()
    await database.botCopy.deleteMany()
    await database.botProfile.deleteMany()
    await database.botLandingList.deleteMany()
    await database.botLandingSettings.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.user.deleteMany()
    for (const [id, name] of [
      [ANN, 'Ann'],
      [BOB, 'Bob'],
      [CAT, null]
    ] as const) {
      await createUser(database, id, at)
      await database.user.update({ where: { id }, data: { name } })
    }
    notifier = new RecordingNotifier()
    now = at
    admin = new LibraryAdmin(
      new PrismaLibraryAdminStore(database),
      new PrismaLibraryCounts(database),
      notifier,
      { now: () => now },
      NO_PREVIEW,
      NO_IMAGES,
      NO_LOG
    )
    landing = new LandingLists(new PrismaLandingListsStore(database), admin, { now: () => now }, NO_LOG)
    controller = new LibraryAdminController(
      admin,
      new ReviewRules(new PrismaReviewSettingsStore(database), NO_TAGS, NO_PLAN, { now: () => at }, randomUUID),
      landing
    )
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('tells each state of a listed bot, and why a published bot is not seen', async () => {
    await publish(ANN, 'Seen')
    await publish(ANN, 'Blocked')
    await publish(BOB, 'Right taken')
    await publish(CAT, 'Unnamed')
    await publish(CAT, 'Unnamed but anonymous', {}, { anonymous: true })
    await publish(ANN, 'Waiting', {}, { review: 'waiting' })
    await publish(ANN, 'Not published', {}, { published: false })
    await publish(ANN, 'Account waits').then((id) => database.bot.update({ where: { id }, data: { userId: ANN } }))
    await database.botProfile.updateMany({
      where: { bot: { name: 'Blocked' } },
      data: { blockedAt: at, blockedReason: 'Spam' }
    })
    await database.user.update({ where: { id: BOB }, data: { mayPublish: false, publishDeniedReason: 'Abuse' } })
    await database.botProfile.updateMany({ where: { bot: { name: 'Account waits' } }, data: { promotedOrder: 4 } })

    const { bots: listed, statistics, total } = await admin.search({})
    const by = Object.fromEntries(listed.map((bot) => [bot.name, `${bot.state}/${String(bot.hiddenBy)}`]))

    expect(total).toBe(7)
    expect(by).toEqual({
      Seen: 'public/null',
      Blocked: 'blocked/null',
      'Right taken': 'hidden/user-may-not-publish',
      Unnamed: 'hidden/author-unnamed',
      'Unnamed but anonymous': 'public/null',
      Waiting: 'hidden/review',
      'Account waits': 'public/null'
    })
    expect(statistics).toMatchObject({ public: 3, blocked: 1, hidden: 3, promoted: 1, landing: 0 })
    // A bot that its user did not publish is listed only while an admin set a place for it
    expect(await names({ show: ADMIN_BOTS_LIBRARY_SHOW.Promoted })).toEqual(['Account waits'])
    const notPublished = await database.botProfile.findFirstOrThrow({ where: { bot: { name: 'Not published' } } })
    await database.botLandingList.create({ data: { language: 'en', version: 1, updatedAt: at } })
    await database.botLandingBot.create({ data: { language: 'en', botId: notPublished.botId, position: 1 } })
    expect((await admin.search({ show: ADMIN_BOTS_LIBRARY_SHOW.Landing })).bots[0]).toMatchObject({
      name: 'Not published',
      state: 'unpublished',
      hiddenBy: null,
      landing: ['en']
    })
  })

  it('filters by state, by tag and by a search, with the characters of a search as letters', async () => {
    await publish(ANN, 'Kyiv Weather', { tags: ['Weather'] })
    await publish(BOB, '100% sure', { tags: ['money'] })
    await database.botProfile.updateMany({
      where: { bot: { name: '100% sure' } },
      data: { blockedAt: at, blockedReason: 'x' }
    })

    expect(await names({ show: ADMIN_BOTS_LIBRARY_SHOW.Public })).toEqual(['Kyiv Weather'])
    expect(await names({ show: ADMIN_BOTS_LIBRARY_SHOW.Blocked })).toEqual(['100% sure'])
    expect(await names({ show: ADMIN_BOTS_LIBRARY_SHOW.Hidden })).toEqual([])
    expect(await names({ tag: 'WEATHER' })).toEqual(['Kyiv Weather'])
    expect(await names({ search: 'kyiv' })).toEqual(['Kyiv Weather'])
    expect(await names({ search: 'BOB' })).toEqual([])
    expect(await names({ search: '%' })).toEqual(['100% sure'])
    expect(await names({ search: '_' })).toEqual([])
    expect(await names({ search: ANN })).toEqual(['Kyiv Weather'])
    expect(await names({ search: 'ann@' })).toEqual([])
  })

  it('orders by the counts and by the places, the newest published first among equals, and cuts pages', async () => {
    const first = await publish(ANN, 'First', {}, { publishedAt: day(1) })
    const second = await publish(BOB, 'Second', {}, { publishedAt: day(2) })
    const third = await publish(CAT, 'Third', {}, { publishedAt: day(3), anonymous: true })
    await database.botLike.createMany({
      data: [
        { botId: first, userId: BOB, createdAt: at },
        { botId: first, userId: CAT, createdAt: at },
        { botId: second, userId: ANN, createdAt: at }
      ]
    })
    // The owner's own copy counts for nothing: Bob's copy of his second bot is left out of its counts
    for (const [user, source, name] of [
      [ANN, third, 'Copy one'],
      [ANN, second, 'Copy two'],
      [CAT, second, 'Copy three'],
      [BOB, second, 'Copy of the owner']
    ] as const) {
      await database.botCopy.create({
        data: {
          copyBotId: await publish(user, name, {}, { published: false }),
          sourceBotId: source,
          userId: user,
          createdAt: at
        }
      })
    }
    await database.botProfile.update({ where: { botId: third }, data: { promotedOrder: 1 } })
    await database.botProfile.update({ where: { botId: second }, data: { promotedOrder: 5 } })

    const order = async (sort: Parameters<LibraryAdmin['search']>[0]['sort']): Promise<string[]> =>
      (await admin.search({ sort, show: ADMIN_BOTS_LIBRARY_SHOW.Public })).bots.map(({ name }) => name)
    expect(await order(ADMIN_BOTS_LIBRARY_SORT.Published)).toEqual(['Third', 'Second', 'First'])
    expect(await order(ADMIN_BOTS_LIBRARY_SORT.Likes)).toEqual(['First', 'Second', 'Third'])
    expect(await order(ADMIN_BOTS_LIBRARY_SORT.Copies)).toEqual(['Second', 'Third', 'First'])
    expect(await order(ADMIN_BOTS_LIBRARY_SORT.Copiers)).toEqual(['Second', 'Third', 'First'])
    expect(await order(ADMIN_BOTS_LIBRARY_SORT.Promoted)).toEqual(['Third', 'Second', 'First'])
    const counts = (await admin.search({ sort: ADMIN_BOTS_LIBRARY_SORT.Copies, show: ADMIN_BOTS_LIBRARY_SHOW.Public }))
      .bots[0]
    expect(counts).toMatchObject({ name: 'Second', likes: 1, copies: 2, copiers: 2, channelPresses: 0 })
    // The presses of the buttons of the channels that owners show (I-243), counted for a bot and summed for the library
    await database.botChannelPress.createMany({
      data: [
        { botId: second, destinationId: 'news', day: new Date('2027-01-08'), presses: 4 },
        { botId: second, destinationId: 'club', day: new Date('2027-01-09'), presses: 3 },
        { botId: third, destinationId: 'news', day: new Date('2027-01-09'), presses: 2 }
      ]
    })
    expect(
      (await admin.search({ sort: ADMIN_BOTS_LIBRARY_SORT.Copies, show: ADMIN_BOTS_LIBRARY_SHOW.Public })).bots[0]
    ).toMatchObject({ name: 'Second', channelPresses: 7 })
    expect((await admin.search({ show: ADMIN_BOTS_LIBRARY_SHOW.Public })).statistics).toMatchObject({
      likes: 3,
      copies: 3,
      copiers: 3,
      channelPresses: 9
    })
    expect(await admin.search({ page: 3, show: ADMIN_BOTS_LIBRARY_SHOW.Public })).toMatchObject({
      bots: [],
      total: 3,
      page: 3,
      pages: 1
    })
  })

  it('writes a block, a place and a mark once, tells the owner of a block and of its end, and leaves a repeat unchanged', async () => {
    const id = await publish(ANN, 'News')

    const blocked = await admin.block(id, 'Spam')
    expect(blocked).toMatchObject({
      ok: true,
      value: { changed: true, value: { state: 'blocked', blockedReason: 'Spam' } }
    })
    expect(await admin.block(id, 'Other')).toMatchObject({
      ok: true,
      value: { changed: false, value: { blockedReason: 'Spam' } }
    })
    expect(notifier.told).toEqual([
      { userId: ANN, kind: NOTIFICATION_KIND.BotLibraryBlocked, params: { botName: 'News', reason: 'Spam' } }
    ])
    expect(await admin.unblock(id)).toMatchObject({ ok: true, value: { changed: true, value: { state: 'public' } } })
    expect(await admin.unblock(id)).toMatchObject({ ok: true, value: { changed: false } })
    expect(notifier.told.map(({ kind }) => kind)).toEqual([
      NOTIFICATION_KIND.BotLibraryBlocked,
      NOTIFICATION_KIND.BotLibraryUnblocked
    ])

    expect(await admin.promote(id, 3)).toMatchObject({ value: { changed: true, value: { promotedOrder: 3 } } })
    expect(await admin.promote(id, 3)).toMatchObject({ value: { changed: false } })
    expect(await admin.promote(id, 1)).toMatchObject({ value: { changed: true, value: { promotedOrder: 1 } } })
    expect(await admin.promote(id, null)).toMatchObject({ value: { changed: true, value: { promotedOrder: null } } })
    expect(await admin.promote(id, null)).toMatchObject({ value: { changed: false } })
    expect(await markForLanding(id)).toMatchObject({ ok: true })
    expect((await admin.search({})).bots[0]).toMatchObject({ landing: ['uk'] })
    expect(await markForLanding(id, false)).toMatchObject({ ok: true })
    expect((await admin.search({})).bots[0]).toMatchObject({ landing: [] })
    // A place is told only when a bot gets its first, and each mark apart (the cases of it are below)
    expect(notifier.told.map(({ kind }) => kind)).toEqual([
      NOTIFICATION_KIND.BotLibraryBlocked,
      NOTIFICATION_KIND.BotLibraryUnblocked,
      NOTIFICATION_KIND.BotLibraryPromoted,
      NOTIFICATION_KIND.BotLibraryOnLanding
    ])
  })

  describe('the notices of a place among the promoted and of a mark for the landing page (I-200)', () => {
    const told = (): string[] => notifier.told.map(({ kind }) => kind)

    it('tells the author of each mark by the name of the public snapshot, with the bot to open, and never the admin', async () => {
      const id = await publish(ANN, 'News')
      // The bot is renamed after its snapshot was made: the public still reads the old name
      await database.bot.update({ where: { id }, data: { name: 'Renamed, not public yet' } })

      await admin.promote(id, 1)
      await markForLanding(id)

      expect(notifier.told).toEqual([
        { userId: ANN, kind: NOTIFICATION_KIND.BotLibraryPromoted, params: { botName: 'News', botId: id } },
        { userId: ANN, kind: NOTIFICATION_KIND.BotLibraryOnLanding, params: { botName: 'News', botId: id } }
      ])
    })

    it('tells the author of an anonymous bot as any other, and nobody else', async () => {
      const id = await publish(BOB, 'Hidden hand', {}, { anonymous: true })
      await publish(ANN, 'Other')

      await admin.promote(id, 1)

      expect(notifier.told).toEqual([
        { userId: BOB, kind: NOTIFICATION_KIND.BotLibraryPromoted, params: { botName: 'Hidden hand', botId: id } }
      ])
    })

    it('tells nothing for a changed place, for a mark taken away, or for the same place set again', async () => {
      const id = await publish(ANN, 'News')
      await admin.promote(id, 3)
      await markForLanding(id)
      expect(told()).toHaveLength(2)

      await admin.promote(id, 1)
      await admin.promote(id, 1)
      await markForLanding(id)
      await admin.promote(id, null)
      await markForLanding(id, false)
      await admin.promote(id, null)

      expect(told()).toHaveLength(2)
    })

    it('tells nothing when the same mark is set again within a day of the last notice, and tells again after the day', async () => {
      const id = await publish(ANN, 'News')
      await admin.promote(id, 1)
      await admin.promote(id, null)
      now = day(20, 20)
      await admin.promote(id, 2)
      expect(told()).toEqual([NOTIFICATION_KIND.BotLibraryPromoted])

      // The landing page's mark has its own day: it was not told yet, so it is told now
      await markForLanding(id)
      expect(told()).toEqual([NOTIFICATION_KIND.BotLibraryPromoted, NOTIFICATION_KIND.BotLibraryOnLanding])

      await admin.promote(id, null)
      now = day(21, 9)
      await admin.promote(id, 1)
      expect(told()).toHaveLength(2)

      await admin.promote(id, null)
      now = day(21, 10)
      await admin.promote(id, 1)
      expect(told()).toEqual([
        NOTIFICATION_KIND.BotLibraryPromoted,
        NOTIFICATION_KIND.BotLibraryOnLanding,
        NOTIFICATION_KIND.BotLibraryPromoted
      ])
    })

    it('tells nothing for a bot that is not public at that moment, and does not use up the day by it', async () => {
      const blocked = await publish(ANN, 'Blocked')
      const unpublished = await publish(ANN, 'Unpublished', {}, { published: false })
      const waiting = await publish(ANN, 'Waiting', {}, { review: 'waiting' })
      await admin.block(blocked, 'Spam')
      notifier.told.length = 0

      for (const id of [blocked, unpublished, waiting]) {
        await admin.promote(id, 1)
        // A bot that is not public cannot be added to a list of the landing page
        expect(await markForLanding(id)).toMatchObject({ ok: false, error: 'not-public' })
      }
      expect(notifier.told).toEqual([])

      // The block ends: the mark is already there, so nothing is new for the author
      await admin.unblock(blocked)
      expect(told()).toEqual([NOTIFICATION_KIND.BotLibraryUnblocked])

      // A mark taken away and set once the bot is public is told at once, since nothing was told before
      await admin.promote(blocked, null)
      await admin.promote(blocked, 1)
      expect(told()).toEqual([NOTIFICATION_KIND.BotLibraryUnblocked, NOTIFICATION_KIND.BotLibraryPromoted])
    })

    it('tells nothing for a bot that does not exist', async () => {
      expect(await admin.promote(randomUUID(), 1)).toMatchObject({ ok: false })
      expect(notifier.told).toEqual([])
    })
  })

  it('refuses a bot that is deleted, unknown or has no profile, and a user who is not there', async () => {
    const gone = await publish(ANN, 'Gone')
    await database.bot.update({ where: { id: gone }, data: { deletedAt: at } })
    const bare = randomUUID()
    await bots.create(
      {
        id: bare,
        userId: ANN,
        name: 'Bare',
        state: 'active',
        runnerGroup: 'default',
        version: 1,
        configuration: ownerConfiguration,
        tokens: [],
        createdAt: at,
        updatedAt: at
      },
      100
    )

    for (const id of [gone, bare, randomUUID()]) {
      expect(await admin.block(id, 'x')).toEqual({ ok: false, error: 'not-found' })
      expect(await admin.unblock(id)).toEqual({ ok: false, error: 'not-found' })
      expect(await admin.promote(id, 1)).toEqual({ ok: false, error: 'not-found' })
    }
    expect(await admin.takeRight(randomUUID(), 'x')).toEqual({ ok: false, error: 'not-found' })
    expect(await admin.giveRight(randomUUID())).toEqual({ ok: false, error: 'not-found' })
    expect(await admin.rightOf(randomUUID())).toBeNull()
    expect(notifier.told).toEqual([])
  })

  it('takes and gives back the right to publish, tells the user once each time, and counts the bots switched in', async () => {
    await publish(BOB, 'One')
    await publish(BOB, 'Two')
    await publish(BOB, 'Off', {}, { published: false })

    expect(await admin.rightOf(BOB)).toEqual({ mayPublish: true, reason: null, publishedBots: 2 })
    expect(await admin.takeRight(BOB, 'Abuse')).toMatchObject({
      ok: true,
      value: { changed: true, value: { mayPublish: false, reason: 'Abuse', publishedBots: 2 } }
    })
    expect(await admin.takeRight(BOB, 'Again')).toMatchObject({ value: { changed: false, value: { reason: 'Abuse' } } })
    expect(await admin.giveRight(BOB)).toMatchObject({
      value: { changed: true, value: { mayPublish: true, reason: null } }
    })
    expect(await admin.giveRight(BOB)).toMatchObject({ value: { changed: false } })
    expect(notifier.told).toEqual([
      { userId: BOB, kind: NOTIFICATION_KIND.PublishRightTaken, params: { reason: 'Abuse' } },
      { userId: BOB, kind: NOTIFICATION_KIND.PublishRightGiven }
    ])
  })

  it('lists the bots with no day of publishing last, and reads a count that is not there as none', async () => {
    const live = await publish(ANN, 'Live', {}, { publishedAt: day(2) })
    const marked = await publish(BOB, 'Marked only', {}, { published: false })
    await database.botProfile.update({
      where: { botId: marked },
      data: { publishedAt: null, promotedOrder: 2 }
    })
    await database.botLandingList.create({ data: { language: 'uk', version: 1, updatedAt: at } })
    await database.botLandingBot.create({ data: { language: 'uk', botId: marked, position: 1 } })
    await database.botProfile.update({ where: { botId: live }, data: { promotedOrder: 9 } })

    for (const sort of Object.values(ADMIN_BOTS_LIBRARY_SORT)) {
      const { bots: listed } = await admin.search({ sort })
      expect(listed).toHaveLength(2)
    }
    expect(await names({ sort: ADMIN_BOTS_LIBRARY_SORT.Published })).toEqual(['Live', 'Marked only'])
    expect(await names({ sort: ADMIN_BOTS_LIBRARY_SORT.Promoted })).toEqual(['Marked only', 'Live'])
    expect((await admin.search({})).bots.find(({ name }) => name === 'Marked only')).toMatchObject({
      publishedAt: null
    })

    // A counter that knows none of the bots gives zeros, and a store that loses a bot after the write refuses it
    const store = new PrismaLibraryAdminStore(database)
    const blind = new LibraryAdmin(
      store,
      { of: () => Promise.resolve(new Map()) },
      notifier,
      { now: () => at },
      NO_PREVIEW,
      NO_IMAGES,
      NO_LOG
    )
    expect((await blind.search({ sort: ADMIN_BOTS_LIBRARY_SORT.Likes })).bots[0]).toMatchObject({
      likes: 0,
      copies: 0,
      copiers: 0
    })
    expect(await blind.block(live, 'x')).toMatchObject({ ok: true, value: { value: { likes: 0 } } })
    const forgetful: LibraryAdminStore = Object.assign(Object.create(store) as LibraryAdminStore, {
      records: () => Promise.resolve([])
    })
    const losing = new LibraryAdmin(
      forgetful,
      new PrismaLibraryCounts(database),
      notifier,
      { now: () => at },
      NO_PREVIEW,
      NO_IMAGES,
      NO_LOG
    )
    expect((await losing.search({})).bots).toEqual([])
    expect(await losing.unblock(live)).toEqual({ ok: false, error: 'not-found' })
  })

  describe('the controller', () => {
    const route = (name: keyof LibraryAdminController): object => Reflect.get(LibraryAdminController.prototype, name)

    it('names the permission of each route, and logs each act with its target, as the answer says it', async () => {
      expect(requiredOf(LibraryAdminController, route('search'))).toEqual([
        PERMISSION.BotsLibraryView,
        PERMISSION.BotsLibraryManage
      ])
      const acts = {
        block: AUDIT_ACTION.BotsLibraryBlock,
        unblock: AUDIT_ACTION.BotsLibraryUnblock,
        promote: AUDIT_ACTION.BotsLibraryPromote,
        unpromote: AUDIT_ACTION.BotsLibraryUnpromote,
        saveLandingSettings: AUDIT_ACTION.BotsLibraryLandingSettings,
        saveLandingList: AUDIT_ACTION.BotsLibraryLandingList,
        copyLandingOrder: AUDIT_ACTION.BotsLibraryLandingCopy,
        take: AUDIT_ACTION.PublishRightTake,
        give: AUDIT_ACTION.PublishRightGive
      } as const
      for (const [name, action] of Object.entries(acts)) {
        expect(requiredOf(LibraryAdminController, route(name as keyof LibraryAdminController))).toEqual([
          PERMISSION.BotsLibraryManage
        ])
        expect(auditedOf(route(name as keyof LibraryAdminController))?.action).toBe(action)
      }

      const id = await publish(ANN, 'News')
      const note = jest.fn()
      const blocked = await controller.block(id, { reason: 'Spam' }, note)
      const of = (name: keyof typeof acts, params: Record<string, string>, answer: unknown, noted = {}): unknown =>
        auditedOf(route(name))?.of({ params, body: undefined, answer, note: noted })
      expect(of('block', { botId: id }, blocked)).toEqual({
        type: AUDIT_TARGET.Bot,
        id,
        change: { name: 'News', reason: 'Spam' }
      })
      expect(of('block', { botId: id }, blocked, { unchanged: true })).toEqual({
        type: AUDIT_TARGET.Bot,
        id,
        change: { name: 'News', unchanged: true }
      })
      expect(note).not.toHaveBeenCalled()
      await controller.block(id, { reason: 'Again' }, note)
      expect(note).toHaveBeenCalledWith({ unchanged: true })

      const unblocked = await controller.unblock(id, jest.fn())
      expect(of('unblock', { botId: id }, unblocked)).toMatchObject({ change: { name: 'News' } })
      const promoted = await controller.promote(id, { order: 4 }, jest.fn())
      expect(of('promote', { botId: id }, promoted)).toMatchObject({ change: { name: 'News', order: 4 } })
      expect(of('unpromote', { botId: id }, await controller.unpromote(id, jest.fn()))).toMatchObject({
        change: { name: 'News' }
      })
      // The lists of the landing page: the log keeps the language, the names in the order visitors see, and the two numbers
      const settings = await controller.saveLandingSettings({ shown: 4, reserve: 2 })
      expect(of('saveLandingSettings', {}, settings)).toEqual({
        type: AUDIT_TARGET.BotsLibrary,
        id: null,
        change: { shown: 4, reserve: 2 }
      })
      const savedNote = jest.fn()
      const saved = await controller.saveLandingList('uk', { version: 0, bots: [id] }, savedNote)
      expect(savedNote).toHaveBeenCalledWith({ written: ['uk'] })
      expect(of('saveLandingList', { language: 'uk' }, saved, { written: ['uk', 'en'] })).toEqual({
        type: AUDIT_TARGET.BotsLibrary,
        id: null,
        // The act wrote the list of another language too, which the log names
        change: { language: 'uk', bots: ['News'], alsoWritten: { en: [] } }
      })
      const copied = await controller.copyLandingOrder('uk', { version: 1 }, jest.fn())
      expect(of('copyLandingOrder', { language: 'uk' }, copied)).toMatchObject({ change: { language: 'uk' } })
      expect((await controller.landingLists()).settings).toEqual({ shown: 4, reserve: 2 })

      const taken = await controller.take(ANN, { reason: 'Abuse' }, jest.fn())
      expect(of('take', { userId: ANN }, taken)).toEqual({
        type: AUDIT_TARGET.User,
        id: ANN,
        change: { reason: 'Abuse' }
      })
      expect(of('take', { userId: ANN }, taken, { unchanged: true })).toMatchObject({ change: { unchanged: true } })
      expect(of('give', {}, await controller.give(ANN, jest.fn()))).toEqual({
        type: AUDIT_TARGET.User,
        id: null,
        change: {}
      })
      expect((await controller.search({ search: 'news' })).bots).toHaveLength(1)
    })

    it('answers 409 with the code of each refusal of a list, and 404 for a language that the site lacks (I-234)', async () => {
      const [a, b, blocked] = [await publish(ANN, 'A'), await publish(ANN, 'B'), await publish(ANN, 'Blocked')]
      await admin.block(blocked, 'Spam')
      await controller.saveLandingSettings({ shown: 1, reserve: 0 })
      await controller.saveLandingList('uk', { version: 0, bots: [a] }, jest.fn())
      const note = jest.fn()
      const code = async (call: Promise<unknown>): Promise<unknown> => {
        try {
          await call
          return 'none'
        } catch (error: unknown) {
          return (error as { getResponse: () => { code: string } }).getResponse().code
        }
      }

      expect(await code(controller.saveLandingList('uk', { version: 0, bots: [] }, note))).toBe('landing_list_stale')
      expect(await code(controller.saveLandingList('uk', { version: 1, bots: [a, b] }, note))).toBe('landing_list_full')
      expect(await code(controller.saveLandingList('en', { version: 0, bots: [blocked] }, note))).toBe(
        'landing_bot_not_public'
      )
      expect(await code(controller.copyLandingOrder('uk', { version: 7 }, note))).toBe('landing_list_stale')
      await expect(controller.saveLandingList('xx', { version: 0, bots: [] }, note)).rejects.toThrow(NotFoundException)
      await expect(controller.copyLandingOrder('xx', { version: 0 }, note)).rejects.toThrow(NotFoundException)
      expect(note).not.toHaveBeenCalled()
    })

    it('answers 404 for an id that is none, a bot that is not there and a user who is not there', async () => {
      const note = jest.fn()
      expect(() => controller.block('not-an-id', { reason: 'x' }, note)).toThrow(NotFoundException)
      await expect(controller.block(randomUUID(), { reason: 'x' }, note)).rejects.toThrow(NotFoundException)
      expect(() => controller.take('not-an-id', { reason: 'x' }, note)).toThrow(NotFoundException)
      await expect(controller.give(randomUUID(), note)).rejects.toThrow(NotFoundException)
    })
  })
})
