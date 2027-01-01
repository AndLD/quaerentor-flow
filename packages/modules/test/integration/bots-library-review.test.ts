import { randomUUID } from 'node:crypto'
import { ConflictException, NotFoundException } from '@nestjs/common'
import { jest } from '@jest/globals'
import {
  ADMIN_BOTS_LIBRARY_SHOW,
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  BOT_REVIEW_STATE,
  type BotProfile,
  PERMISSION,
  REVIEW_BASIS,
  USER_TAG_COLOUR
} from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { auditedOf, requiredOf } from '../../src/access/index.js'
import type { LandingLists } from '../../src/bots-library/application/landing-lists.js'
import { LibraryAdminController } from '../../src/bots-library/interfaces/library-admin.controller.js'
import { BotImages } from '../../src/bot-images/application/bot-images.js'
import type { AdminRead } from '../../src/bots-library/application/library-admin-store.js'
import { PrismaBotImageStore } from '../../src/bot-images/infrastructure/prisma-bot-image-store.js'
import { PROFILE_SAVE } from '../../src/bots-library/application/bots-library-store.js'
import { BotsLibrary, PROFILE_FAILURE } from '../../src/bots-library/application/bots-library.js'
import { LibraryAdmin, LIBRARY_ADMIN_REFUSAL } from '../../src/bots-library/application/library-admin.js'
import { LibraryList } from '../../src/bots-library/application/library-list.js'
import { REVIEW_RULES_REFUSAL, ReviewRules } from '../../src/bots-library/application/review-rules.js'
import { PrismaBotsLibraryStore } from '../../src/bots-library/infrastructure/prisma-bots-library-store.js'
import { PrismaLibraryAdminStore } from '../../src/bots-library/infrastructure/prisma-library-admin-store.js'
import { PrismaLibraryCounts } from '../../src/bots-library/infrastructure/prisma-library-counts.js'
import { PrismaLibraryListStore } from '../../src/bots-library/infrastructure/prisma-library-list-store.js'
import { PrismaLibraryRuns } from '../../src/bots-library/infrastructure/prisma-library-runs.js'
import { PrismaReviewSettingsStore } from '../../src/bots-library/infrastructure/prisma-review-settings-store.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import type { StoredBot } from '../../src/bots/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { USER_TAG_REFUSAL, UserTags } from '../../src/user-tags/application/user-tags.js'
import { PrismaUserTagStore } from '../../src/user-tags/infrastructure/prisma-user-tag-store.js'
import { createUser } from '../support/accounts/create-user.js'
import { MemoryFiles } from '../support/accounts/memory-files.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'
import { fakeSources } from '../support/sources-view.js'

const NO_LOG = { warn: () => undefined }

const START = new Date('2026-12-24T10:00:00Z')
const ANN = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const ANN_BOT = '00000000-0000-4000-8000-0000000000a1'
const BOB_BOT = '00000000-0000-4000-8000-0000000000b1'

describe('the review before a bot is in the bots library (task 25.10)', () => {
  let database: Database
  let drop: () => Promise<void>
  let now = START
  const clock = { now: () => now }
  const paid = new Set<string>()
  let notifier: RecordingNotifier
  let tags: UserTags
  let review: ReviewRules
  let library: BotsLibrary
  let admin: LibraryAdmin
  let list: LibraryList
  let bots: PrismaBotRepository
  let images: BotImages
  const files = new MemoryFiles()

  const bot = (id: string, userId: string, name: string): StoredBot => ({
    id,
    userId,
    name,
    state: 'active',
    runnerGroup: 'default',
    version: 1,
    configuration: ownerConfiguration,
    tokens: [],
    createdAt: START,
    updatedAt: START
  })
  const later = (minutes: number): Date => {
    now = new Date(now.getTime() + minutes * 60_000)
    return now
  }
  const tag = async (title: string): Promise<string> => {
    const made = await tags.create({ title, colour: USER_TAG_COLOUR.Teal })
    if (!made.ok) throw new Error('no tag')
    return made.value.id
  }
  /** Saves the settings against the settings as they stand, as a page that has just read them does. */
  const setReview = async (
    input: Omit<Parameters<ReviewRules['save']>[0], 'basedOn'>
  ): ReturnType<ReviewRules['save']> => review.save({ ...input, basedOn: (await review.settings()).updatedAt })
  /** Saves the bot again with these tags, as a page that has just read it does. */
  const saveTagsOf = async (userId: string, botId: string, tagsOf: string[]): Promise<void> => {
    const { version } = await database.bot.findUniqueOrThrow({ where: { id: botId } })
    await bots.saveVersion(userId, botId, {
      version,
      configuration: { ...ownerConfiguration, tags: tagsOf },
      at: later(1)
    })
  }
  /** An approval by an admin who read the bot a moment ago, after the last snapshot was made. */
  /** What an admin reads of a bot, which a decision says back: the snapshot, and the last decision. */
  const readNow = async (botId: string): Promise<AdminRead> => {
    const [found] = (await admin.search({ search: botId })).bots
    return {
      snapshotId: found?.snapshotId ?? null,
      decidedAt: found?.review.decidedAt ? new Date(found.review.decidedAt) : null
    }
  }
  const jsonRead = async (botId: string): Promise<{ snapshotId: string | null; decidedAt: string | null }> => {
    const { snapshotId, decidedAt } = await readNow(botId)
    return { snapshotId, decidedAt: decidedAt?.toISOString() ?? null }
  }
  const approve = async (botId: string): ReturnType<LibraryAdmin['approve']> =>
    admin.approve(botId, await readNow(botId))
  const publish = (userId: string, botId: string): ReturnType<BotsLibrary['update']> =>
    library.update(userId, botId, { published: true })
  const inLibrary = async (): Promise<string[]> =>
    (await list.search({ text: '', tags: [], order: 'likes', page: 1 })).cards.map(({ id }) => id)

  beforeAll(async () => {
    const test = await createTestDatabase('bots_library_review')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    bots = new PrismaBotRepository(database)
    tags = new UserTags(new PrismaUserTagStore(database), clock, randomUUID)
    review = new ReviewRules(
      new PrismaReviewSettingsStore(database),
      tags,
      { hasPaidPlan: (userId) => Promise.resolve(paid.has(userId)) },
      clock,
      randomUUID
    )
    const counts = new PrismaLibraryCounts(database)
    notifier = new RecordingNotifier()
    images = new BotImages(files, new PrismaBotImageStore(database), clock, { warn: () => undefined })
    library = new BotsLibrary(
      new PrismaBotsLibraryStore(database),
      counts,
      fakeSources(),
      clock,
      images,
      new PrismaLibraryRuns(database),
      review,
      notifier
    )
    admin = new LibraryAdmin(new PrismaLibraryAdminStore(database), counts, notifier, clock, library, images, NO_LOG)
    list = new LibraryList(new PrismaLibraryListStore(database), counts)
  })

  beforeEach(async () => {
    now = START
    paid.clear()
    notifier.told.length = 0
    notifier.admins.length = 0
    await database.botReviewRule.deleteMany()
    await database.botReviewSettings.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.userTagAssignment.deleteMany()
    await database.userTag.deleteMany()
    await database.user.deleteMany()
    await createUser(database, ANN, START)
    await createUser(database, BOB, START)
    await database.user.update({ where: { id: ANN }, data: { name: 'Ann' } })
    await database.user.update({ where: { id: BOB }, data: { name: 'Bob' } })
    await bots.create(bot(ANN_BOT, ANN, 'Ann news'), 10)
    await bots.create(bot(BOB_BOT, BOB, 'Bob news'), 10)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  describe('with nothing set', () => {
    it('is off for everyone: a bot is public as soon as its user publishes it, and no admin is told', async () => {
      expect(await review.settings()).toMatchObject({
        unpaid: false,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: [],
        updatedAt: null
      })

      const published = await publish(ANN, ANN_BOT)

      expect(published).toMatchObject({
        ok: true,
        value: { published: true, public: true, review: BOT_REVIEW_STATE.None, reviewRequired: false }
      })
      expect(await inLibrary()).toEqual([ANN_BOT])
      expect(notifier.admins).toEqual([])
    })
  })

  describe('the settings', () => {
    it('are saved whole, with the rules in the order given, and a rule keeps its id when it is saved again', async () => {
      const vip = await tag('VIP')
      const trial = await tag('Trial')

      const saved = await setReview({
        unpaid: true,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: [
          { tagIds: [vip], review: false, reviewUpdates: false },
          { tagIds: [vip, trial], review: true, reviewUpdates: false }
        ]
      })

      if (!saved.ok) throw new Error('not saved')
      expect(saved.value).toMatchObject({ unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false })
      expect(
        saved.value.rules.map(({ review: value, tags: held }) => [value, held.map(({ title }) => title).sort()])
      ).toEqual([
        [false, ['VIP']],
        [true, ['Trial', 'VIP']]
      ])
      expect(saved.value.availableTags.map(({ title }) => title).sort()).toEqual(['Trial', 'VIP'])

      const [first, second] = saved.value.rules
      const reordered = await setReview({
        unpaid: true,
        unpaidUpdates: false,
        paid: true,
        paidUpdates: false,
        rules: [
          { id: second?.id, tagIds: [vip, trial], review: true, reviewUpdates: false },
          { id: first?.id, tagIds: [vip], review: false, reviewUpdates: false },
          { id: randomUUID(), tagIds: [trial], review: false, reviewUpdates: false }
        ]
      })
      if (!reordered.ok) throw new Error('not saved')
      expect(reordered.value.rules.map(({ id }) => id).slice(0, 2)).toEqual([second?.id, first?.id])
      // An id the page invented is not kept: the new rule has its own
      expect(reordered.value.rules).toHaveLength(3)
      expect(reordered.value.rules[2]?.id).not.toBe(reordered.value.rules[0]?.id)
      expect(await database.botReviewRule.count()).toBe(3)
    })

    it('refuse a tag that is not there, and leave the saved settings as they were', async () => {
      const vip = await tag('VIP')
      await setReview({
        unpaid: true,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: [{ tagIds: [vip], review: true, reviewUpdates: false }]
      })

      const refused = await setReview({
        unpaid: false,
        unpaidUpdates: false,
        paid: true,
        paidUpdates: false,
        rules: [{ tagIds: [randomUUID()], review: true, reviewUpdates: false }]
      })

      expect(refused).toEqual({ ok: false, error: REVIEW_RULES_REFUSAL.TagMissing })
      expect(await review.settings()).toMatchObject({
        unpaid: true,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: [{ review: true }]
      })
    })
  })

  describe('a page of the settings that was left open', () => {
    it('cannot write old values over what another admin saved since, and two saves from one reading make one', async () => {
      const first = await review.save({
        basedOn: null,
        unpaid: true,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: []
      })
      if (!first.ok) throw new Error('not saved')

      // A page that read nothing is refused once the settings exist
      expect(
        await review.save({
          basedOn: null,
          unpaid: false,
          unpaidUpdates: false,
          paid: false,
          paidUpdates: false,
          rules: []
        })
      ).toEqual({
        ok: false,
        error: REVIEW_RULES_REFUSAL.Stale
      })
      expect(await review.settings()).toMatchObject({ unpaid: true })

      later(1)
      const [one, other] = await Promise.all([
        review.save({
          basedOn: first.value.updatedAt,
          unpaid: false,
          unpaidUpdates: false,
          paid: true,
          paidUpdates: false,
          rules: []
        }),
        review.save({
          basedOn: first.value.updatedAt,
          unpaid: true,
          unpaidUpdates: false,
          paid: true,
          paidUpdates: false,
          rules: []
        })
      ])

      expect([one.ok, other.ok].sort()).toEqual([false, true])
      expect([one, other].find(({ ok }) => !ok)).toEqual({ ok: false, error: REVIEW_RULES_REFUSAL.Stale })
    })
  })

  describe('a tag that a rule names', () => {
    it('cannot be deleted before it is taken out of the rule, and the page can count where it stands', async () => {
      const vip = await tag('VIP')
      const rules = await setReview({
        unpaid: false,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: [{ tagIds: [vip], review: true, reviewUpdates: false }]
      })
      if (!rules.ok) throw new Error('not saved')

      expect(await tags.delete(vip)).toEqual({ ok: false, error: USER_TAG_REFUSAL.InUse })
      expect((await tags.list()).find(({ id }) => id === vip)?.reviewRules).toBe(1)

      await setReview({ unpaid: false, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })

      expect(await tags.delete(vip)).toMatchObject({ ok: true })
    })

    it('is never left in a rule when one admin deletes it and another saves the rule at the same moment', async () => {
      for (let round = 0; round < 8; round += 1) {
        const id = await tag(`Tag ${String(round)}`)

        const [saved, deleted] = await Promise.all([
          setReview({
            unpaid: false,
            unpaidUpdates: false,
            paid: false,
            paidUpdates: false,
            rules: [{ tagIds: [id], review: true, reviewUpdates: false }]
          }),
          tags.delete(id)
        ])

        // One of the two wins, the other is refused; never both, and never a rule with a tag that is gone
        expect(saved.ok !== deleted.ok).toBe(true)
        const held = await database.botReviewRuleTag.count({ where: { tagId: id } })
        expect(held).toBe(saved.ok ? 1 : 0)
        expect((await database.userTag.count({ where: { id } })) === 1).toBe(saved.ok)
        await setReview({ unpaid: false, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
        await tags.delete(id)
      }
    })
  })

  describe('a bot that is published', () => {
    it('waits where the value for its plan is on, tells the admins once, and no public page, search or copy finds it', async () => {
      await setReview({ unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })

      const published = await publish(ANN, ANN_BOT)

      expect(published).toMatchObject({
        ok: true,
        value: { published: true, public: false, review: BOT_REVIEW_STATE.Waiting, reviewRequired: true }
      })
      expect(await library.publicBot(ANN_BOT)).toBeNull()
      expect(await library.publicRuns(ANN_BOT)).toBeNull()
      expect(await inLibrary()).toEqual([])
      expect(await library.tagSuggestions(BOB)).toEqual({ tags: [] })
      expect(notifier.admins).toEqual([
        expect.objectContaining({
          kind: NOTIFICATION_KIND.BotAwaitsLibraryReview,
          params: { botId: ANN_BOT, botName: 'Ann news' }
        })
      ])
      // The admins' page lists it with the rule it came by, and the owner reads the preview of it as everyone would
      const page = await admin.search({ show: ADMIN_BOTS_LIBRARY_SHOW.Waiting })
      expect(page.statistics).toMatchObject({ waiting: 1, public: 0 })
      expect(page.bots).toMatchObject([
        {
          botId: ANN_BOT,
          state: 'hidden',
          hiddenBy: 'review',
          review: { state: 'waiting', basis: REVIEW_BASIS.Unpaid }
        }
      ])
      expect(await admin.preview(ANN_BOT)).toMatchObject({ id: ANN_BOT, name: 'Ann news' })
    })

    it('is for the paid users by their own value, and a user with a paid plan is not asked where only the unpaid are', async () => {
      paid.add(BOB)
      await setReview({ unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })

      await publish(ANN, ANN_BOT)
      await publish(BOB, BOB_BOT)

      expect(await inLibrary()).toEqual([BOB_BOT])
      // A publishing again of a bot that was public before is an update, which has its own value
      await setReview({ unpaid: false, unpaidUpdates: false, paid: true, paidUpdates: true, rules: [] })
      await library.update(ANN, ANN_BOT, { published: false })
      await library.update(BOB, BOB_BOT, { published: false })
      await publish(ANN, ANN_BOT)
      await publish(BOB, BOB_BOT)
      expect(await inLibrary()).toEqual([ANN_BOT])
    })

    it('is by a rule over the plan, and the first rule that fits holds', async () => {
      const vip = await tag('VIP')
      const trial = await tag('Trial')
      await database.userTagAssignment.createMany({
        data: [
          { userId: ANN, tagId: vip, createdAt: START },
          { userId: ANN, tagId: trial, createdAt: START },
          { userId: BOB, tagId: trial, createdAt: START }
        ]
      })
      // Every unpaid user waits, a user with both tags is freed, and a user of the tag "Trial" waits (below the first)
      await setReview({
        unpaid: true,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: [
          { tagIds: [vip, trial], review: false, reviewUpdates: false },
          { tagIds: [trial], review: true, reviewUpdates: false }
        ]
      })

      expect(await review.holdingFor(ANN)).toMatchObject({ review: false, basis: REVIEW_BASIS.Tags })
      expect(await review.holdingFor(BOB)).toMatchObject({ review: true, basis: REVIEW_BASIS.Tags })
      const decision = await review.decisionFor(BOB)
      expect(decision).toMatchObject({ review: true, basis: 'tags', paidPlan: false, rule: { review: true } })
      expect(decision.tags.map(({ title }) => title)).toEqual(['Trial'])

      await publish(ANN, ANN_BOT)
      await publish(BOB, BOB_BOT)
      expect(await inLibrary()).toEqual([ANN_BOT])
      expect((await admin.search({ show: ADMIN_BOTS_LIBRARY_SHOW.Waiting })).bots[0]?.review).toMatchObject({
        basis: 'tags',
        ruleTags: [{ title: 'Trial' }]
      })
    })

    it('stays as it is when the values, the rules or the user change: only what the user asks again is decided anew', async () => {
      await setReview({ unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
      await publish(ANN, ANN_BOT)
      await publish(BOB, BOB_BOT)
      await approve(BOB_BOT)

      await setReview({ unpaid: false, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
      paid.add(ANN)

      expect(await inLibrary()).toEqual([BOB_BOT])
      expect(await library.profileOf(ANN, ANN_BOT)).toMatchObject({
        ok: true,
        value: { review: 'waiting', reviewRequired: false }
      })
      expect((await admin.search({ show: ADMIN_BOTS_LIBRARY_SHOW.Waiting })).bots.map(({ botId }) => botId)).toEqual([
        ANN_BOT
      ])

      // The user takes the request back, and asks again: now it is public at once
      await library.update(ANN, ANN_BOT, { published: false })
      expect(await library.profileOf(ANN, ANN_BOT)).toMatchObject({
        ok: true,
        value: { published: false, review: 'none' }
      })
      await publish(ANN, ANN_BOT)
      expect((await inLibrary()).sort()).toEqual([ANN_BOT, BOB_BOT].sort())
    })

    it('leaves a waiting bot waiting when the rule that asked for it is taken out, and says the rule is gone', async () => {
      const vip = await tag('VIP')
      await database.userTagAssignment.create({ data: { userId: ANN, tagId: vip, createdAt: START } })
      await setReview({
        unpaid: false,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: [{ tagIds: [vip], review: true, reviewUpdates: false }]
      })
      await publish(ANN, ANN_BOT)

      await setReview({ unpaid: false, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })

      const [found] = (await admin.search({ show: ADMIN_BOTS_LIBRARY_SHOW.Waiting })).bots
      expect(found?.review).toMatchObject({ state: 'waiting', basis: 'tags', ruleTags: null })
    })
  })

  describe('two requests of the owner at the same moment', () => {
    it('never leave a bot public with no review where the review holds: a switch off and a switch on make one decision', async () => {
      await setReview({ unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
      await publish(ANN, ANN_BOT)

      for (let round = 0; round < 12; round += 1) {
        await Promise.all([
          library.update(ANN, ANN_BOT, { published: false }),
          library.update(ANN, ANN_BOT, { published: true })
        ])

        const profile = await database.botProfile.findUniqueOrThrow({ where: { botId: ANN_BOT } })
        // Either it is off, or it is on and waits: public with no review is the one state that must not be
        expect(profile.published ? profile.review : BOT_REVIEW_STATE.None).toMatch(/none|waiting/)
        if (profile.published) expect(profile.review).toBe(BOT_REVIEW_STATE.Waiting)
        expect(await inLibrary()).toEqual([])
        await library.update(ANN, ANN_BOT, { published: true })
      }
    })

    it('are refused by the store when the profile is not as it was read, and a profile made first makes the second creation refused', async () => {
      const store = new PrismaBotsLibraryStore(database)
      const expected = {
        exists: false,
        published: false,
        review: BOT_REVIEW_STATE.None,
        waiting: null,
        public: null
      }

      expect((await store.saveProfile(BOB, BOB_BOT, { description: 'first' }, now, expected)).outcome).toBe(
        PROFILE_SAVE.Saved
      )
      expect((await store.saveProfile(BOB, BOB_BOT, { description: 'second' }, now, expected)).outcome).toBe(
        PROFILE_SAVE.Conflict
      )
      expect(
        (
          await store.saveProfile(BOB, BOB_BOT, { published: true }, now, {
            ...expected,
            exists: true,
            published: true
          })
        ).outcome
      ).toBe(PROFILE_SAVE.Conflict)
      expect((await store.saveProfile(ANN, BOB_BOT, { description: 'x' }, now, expected)).outcome).toBe(
        PROFILE_SAVE.Missing
      )
      expect((await database.botProfile.findUniqueOrThrow({ where: { botId: BOB_BOT } })).description).toBe('first')
    })

    it('tell the user to try again when the profile keeps changing, and decide anew after one change', async () => {
      const real = new PrismaBotsLibraryStore(database)
      const conflicting = new BotsLibrary(
        Object.assign(Object.create(real) as PrismaBotsLibraryStore, {
          saveProfile: () => Promise.resolve({ outcome: PROFILE_SAVE.Conflict, released: [] })
        }),
        new PrismaLibraryCounts(database),
        fakeSources(),
        clock,
        new BotImages(new MemoryFiles(), new PrismaBotImageStore(database), clock, { warn: () => undefined }),
        new PrismaLibraryRuns(database),
        review,
        notifier
      )

      expect(await conflicting.update(ANN, ANN_BOT, { published: true })).toEqual({
        ok: false,
        error: PROFILE_FAILURE.Busy
      })
    })
  })

  describe('the decision of an admin', () => {
    beforeEach(async () => {
      await setReview({ unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
      await publish(ANN, ANN_BOT)
      notifier.told.length = 0
    })

    it('approves a bot: it is public at once, its user is told, and a repeat changes nothing', async () => {
      const approved = await approve(ANN_BOT)

      expect(approved).toMatchObject({
        ok: true,
        value: { changed: true, value: { state: 'public', review: { state: 'approved' } } }
      })
      expect(await inLibrary()).toEqual([ANN_BOT])
      expect(notifier.told).toEqual([
        expect.objectContaining({
          userId: ANN,
          kind: NOTIFICATION_KIND.BotLibraryApproved,
          params: { botName: 'Ann news' }
        })
      ])
      expect(await approve(ANN_BOT)).toMatchObject({ ok: true, value: { changed: false } })
      expect(notifier.told).toHaveLength(1)
    })

    it('rejects a bot with a reason that its user reads, and the user may change it and ask again', async () => {
      const rejected = await admin.reject(ANN_BOT, 'The words are not about news', await readNow(ANN_BOT))

      expect(rejected).toMatchObject({
        ok: true,
        value: { changed: true, value: { review: { state: 'rejected', reason: 'The words are not about news' } } }
      })
      expect(await inLibrary()).toEqual([])
      expect(notifier.told).toEqual([
        expect.objectContaining({
          userId: ANN,
          kind: NOTIFICATION_KIND.BotLibraryRejected,
          params: { botName: 'Ann news', reason: 'The words are not about news' }
        })
      ])
      expect(await library.profileOf(ANN, ANN_BOT)).toMatchObject({
        ok: true,
        value: { review: 'rejected', reviewReason: 'The words are not about news', public: false }
      })
      // A second rejection keeps the first reason and tells no one again
      expect(await admin.reject(ANN_BOT, 'Another', await readNow(ANN_BOT))).toMatchObject({
        ok: true,
        value: { changed: false, value: { review: { reason: 'The words are not about news' } } }
      })
      expect(notifier.told).toHaveLength(1)

      notifier.admins.length = 0
      const asked = await publish(ANN, ANN_BOT)
      expect(asked).toMatchObject({ ok: true, value: { review: 'waiting', reviewReason: null, public: false } })
      expect(notifier.admins).toHaveLength(1)
    })

    it('refuses to approve a bot that was never asked to wait, and to reject one that is approved', async () => {
      await setReview({ unpaid: false, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
      await publish(BOB, BOB_BOT)

      expect(await approve(BOB_BOT)).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.NotWaiting })
      expect(await admin.reject(BOB_BOT, 'No', await readNow(BOB_BOT))).toEqual({
        ok: false,
        error: LIBRARY_ADMIN_REFUSAL.NotWaiting
      })
      await approve(ANN_BOT)
      expect(await admin.reject(ANN_BOT, 'No', await readNow(ANN_BOT))).toEqual({
        ok: false,
        error: LIBRARY_ADMIN_REFUSAL.NotWaiting
      })
      expect(await approve(randomUUID())).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.NotFound })
    })

    it('leaves a bot that its user took out with no review at all, so that a rejected one is not left rejected', async () => {
      await admin.reject(ANN_BOT, 'No', await readNow(ANN_BOT))

      await library.update(ANN, ANN_BOT, { published: false })

      expect(await library.profileOf(ANN, ANN_BOT)).toMatchObject({
        ok: true,
        value: { published: false, review: 'none', reviewReason: null }
      })
    })
  })

  describe('an approval of what the admin read', () => {
    beforeEach(async () => {
      await setReview({ unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
      await publish(ANN, ANN_BOT)
    })

    it('is refused for a snapshot that its user made after it was read, and goes through for the one that was read', async () => {
      const read = await readNow(ANN_BOT)
      later(1)
      // The user takes the bot out and asks again: the snapshot that waits is another one, and what was read is not approved
      await library.update(ANN, ANN_BOT, { published: false })
      await publish(ANN, ANN_BOT)

      expect(await admin.approve(ANN_BOT, read)).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.Stale })
      expect(await inLibrary()).toEqual([])
      expect(notifier.told).toEqual([])

      expect(await admin.approve(ANN_BOT, await readNow(ANN_BOT))).toMatchObject({ ok: true, value: { changed: true } })
      expect(await inLibrary()).toEqual([ANN_BOT])
    })

    it('is refused for a bot that another admin decided on after it was read, so that a rejection is not overturned unseen', async () => {
      const read = await readNow(ANN_BOT)
      later(1)
      await admin.reject(ANN_BOT, 'No', await readNow(ANN_BOT))

      expect(await admin.approve(ANN_BOT, read)).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.Stale })
    })

    it('is not refused for a save of the bot or of its profile after it was read: what is approved is the snapshot, and no save changes it', async () => {
      const read = await readNow(ANN_BOT)
      await bots.saveVersion(ANN, ANN_BOT, {
        version: 1,
        configuration: { ...ownerConfiguration, tags: ['New'] },
        at: later(1)
      })
      await library.update(ANN, ANN_BOT, { description: 'Changed after the admin read it' })
      await database.bot.update({ where: { id: ANN_BOT }, data: { name: 'Renamed' } })

      expect(await admin.approve(ANN_BOT, read)).toMatchObject({ ok: true, value: { changed: true } })
      // The public page has what the admin read, and not what the user saved since
      expect(await library.publicBot(ANN_BOT)).toMatchObject({ name: 'Ann news', description: '', tags: [] })
    })

    it('tells the user that the bot is in the library only when it is, and not when an admin blocked it meanwhile', async () => {
      await admin.block(ANN_BOT, 'Spam')
      notifier.told.length = 0

      expect(await admin.approve(ANN_BOT, await readNow(ANN_BOT))).toMatchObject({
        ok: true,
        value: { value: { state: 'blocked' } }
      })

      expect(notifier.told).toEqual([])
      expect(await inLibrary()).toEqual([])
    })

    it('is not asked for by a preview of a bot that its user never published', async () => {
      await library.update(BOB, BOB_BOT, { description: 'Only a description' })

      expect(await admin.preview(BOB_BOT)).toBeNull()
      expect(await admin.previewRuns(BOB_BOT)).toBeNull()
      expect(await admin.preview(ANN_BOT)).toMatchObject({ id: ANN_BOT })
    })
  })

  describe('an update of an approved bot, with no review of the updates', () => {
    beforeEach(async () => {
      await setReview({ unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
      await publish(ANN, ANN_BOT)
      later(10)
      await approve(ANN_BOT)
    })

    const changed = async (): Promise<boolean> => (await admin.search({})).bots[0]?.review.changedSinceApproval ?? false
    const saveTags = (tags: string[]): Promise<void> => saveTagsOf(ANN, ANN_BOT, tags)

    it('is public at once and marked for the admins until they look again, and no save before it is', async () => {
      expect(await changed()).toBe(false)
      expect((await admin.search({})).statistics.changed).toBe(0)

      await saveTags(['New'])
      await library.update(ANN, ANN_BOT, { description: 'A new description' })
      await database.bot.update({ where: { id: ANN_BOT }, data: { name: 'Renamed' } })
      // Nothing is public, and nothing is marked, before the press
      expect(await library.publicBot(ANN_BOT)).toMatchObject({ name: 'Ann news', tags: [], description: '' })
      expect(await changed()).toBe(false)

      later(5)
      expect(await library.updateSnapshot(ANN, ANN_BOT)).toMatchObject({ ok: true, value: { public: true } })

      expect(await library.publicBot(ANN_BOT)).toMatchObject({
        name: 'Renamed',
        tags: ['New'],
        description: 'A new description'
      })
      expect(await inLibrary()).toEqual([ANN_BOT])
      expect(await changed()).toBe(true)
      expect((await admin.search({ show: ADMIN_BOTS_LIBRARY_SHOW.Changed })).bots.map(({ botId }) => botId)).toEqual([
        ANN_BOT
      ])
      expect((await admin.search({})).statistics).toMatchObject({ changed: 1, waiting: 0 })
      expect(notifier.admins).toHaveLength(1)

      later(5)
      expect(await approve(ANN_BOT)).toMatchObject({
        ok: true,
        value: { changed: true, value: { review: { changedSinceApproval: false } } }
      })
      // Looking again tells the user nothing, and an update after it is marked anew
      expect(notifier.told.filter(({ kind }) => kind === NOTIFICATION_KIND.BotLibraryApproved)).toHaveLength(1)
      expect(await changed()).toBe(false)
      later(5)
      await saveTags(['Newer'])
      await library.updateSnapshot(ANN, ANN_BOT)
      expect(await changed()).toBe(true)
    })

    it('is not marked for a save that changes nothing the public sees, and the user is asked for nothing', async () => {
      await bots.saveVersion(ANN, ANN_BOT, {
        version: 1,
        configuration: {
          ...ownerConfiguration,
          reviewBeforePublishing: true,
          destinations: ownerConfiguration.destinations.map((destination) => ({
            ...destination,
            channel: '@another_channel_7'
          }))
        },
        at: later(1)
      })

      expect(await library.profileOf(ANN, ANN_BOT)).toMatchObject({
        ok: true,
        value: { snapshot: { differences: [] } }
      })
    })

    it('is not marked for the version that a run of a draft leaves, which is never the live settings', async () => {
      later(5)
      await database.botVersion.create({
        data: { botId: ANN_BOT, version: -1, configuration: ownerConfiguration, createdAt: now }
      })

      expect(await changed()).toBe(false)
      expect((await admin.search({ show: ADMIN_BOTS_LIBRARY_SHOW.Changed })).bots).toEqual([])
      expect((await admin.search({})).statistics.changed).toBe(0)
    })

    it('is not marked for what an admin does to the bot, such as a block or a place among the promoted', async () => {
      later(5)
      await admin.promote(ANN_BOT, 1)
      await admin.block(ANN_BOT, 'Wait')
      await admin.unblock(ANN_BOT)

      expect(await changed()).toBe(false)
    })

    it('says what differs, in the places of the page, and nothing for a profile saved with the same values', async () => {
      await library.update(ANN, ANN_BOT, { description: '' })
      await library.update(ANN, ANN_BOT, { anonymous: false })
      expect(await differences()).toEqual([])

      await saveTags(['New'])
      await library.update(ANN, ANN_BOT, { description: 'A new description', coverColor: 'teal' })
      await database.bot.update({ where: { id: ANN_BOT }, data: { name: 'Renamed' } })

      expect(await differences()).toEqual(['name', 'tags', 'description', 'cover'])
      await library.updateSnapshot(ANN, ANN_BOT)
      expect(await differences()).toEqual([])
    })

    it('is told apart for a picture that the user sets or takes away', async () => {
      const pictures = new PrismaBotImageStore(database)
      await pictures.setKey(ANN_BOT, 'image', 'bot-images/offensive.jpg', now)

      expect(await differences()).toEqual(['image'])
      expect(await library.publicBot(ANN_BOT)).toMatchObject({ image: null })
      await library.updateSnapshot(ANN, ANN_BOT)
      expect(await library.publicBot(ANN_BOT)).toMatchObject({ image: '/api/files/bot-images/offensive.jpg' })
    })

    const differences = async (): Promise<string[]> => {
      const profile = await library.profileOf(ANN, ANN_BOT)
      return profile.ok ? profile.value.snapshot.differences : ['no profile']
    }
  })

  describe('the routes of the admins', () => {
    const route = (name: keyof LibraryAdminController): object => Reflect.get(LibraryAdminController.prototype, name)
    let controller: LibraryAdminController
    beforeEach(() => {
      controller = new LibraryAdminController(admin, review, {} as unknown as LandingLists)
    })

    it('name the permission of each route, and log each act with what is set after it', async () => {
      for (const name of ['reviewSettings', 'userReview', 'preview', 'previewRuns'] as const) {
        expect(requiredOf(LibraryAdminController, route(name))).toEqual([
          PERMISSION.BotsLibraryView,
          PERMISSION.BotsLibraryManage
        ])
      }
      for (const name of ['saveReviewSettings', 'approve', 'reject'] as const) {
        expect(requiredOf(LibraryAdminController, route(name))).toEqual([PERMISSION.BotsLibraryManage])
      }
      expect(auditedOf(route('saveReviewSettings'))?.action).toBe(AUDIT_ACTION.BotsLibraryReviewRules)
      expect(auditedOf(route('approve'))?.action).toBe(AUDIT_ACTION.BotsLibraryApprove)
      expect(auditedOf(route('reject'))?.action).toBe(AUDIT_ACTION.BotsLibraryReject)

      const vip = await tag('VIP')
      const saved = await controller.saveReviewSettings({
        basedOn: null,
        unpaid: true,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: [{ tagIds: [vip], review: false, reviewUpdates: false }]
      })
      expect(
        auditedOf(route('saveReviewSettings'))?.of({ params: {}, body: undefined, answer: saved, note: {} })
      ).toEqual({
        type: AUDIT_TARGET.BotsLibrary,
        id: null,
        change: {
          unpaid: true,
          unpaidUpdates: false,
          paid: false,
          paidUpdates: false,
          rules: [{ review: false, reviewUpdates: false, tags: ['VIP'] }]
        }
      })
      expect(await controller.reviewSettings()).toMatchObject({ unpaid: true })

      await publish(ANN, ANN_BOT)
      const note = jest.fn()
      const approved = await controller.approve(ANN_BOT, await jsonRead(ANN_BOT), note)
      expect(note).not.toHaveBeenCalled()
      expect(
        auditedOf(route('approve'))?.of({ params: { botId: ANN_BOT }, body: undefined, answer: approved, note: {} })
      ).toEqual({
        type: AUDIT_TARGET.Bot,
        id: ANN_BOT,
        change: { name: 'Ann news', review: 'approved', basis: 'unpaid' }
      })
      await controller.approve(ANN_BOT, await jsonRead(ANN_BOT), note)
      expect(note).toHaveBeenCalledWith({ unchanged: true })
      // A call that names no bot in its path is logged with no id
      expect(
        auditedOf(route('approve'))?.of({ params: {}, body: undefined, answer: approved, note: {} })
      ).toMatchObject({
        id: null
      })
    })

    it('answer 409 for a bot changed after it was read and for settings changed after they were read, and note a look at an approved bot', async () => {
      await setReview({ unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
      await publish(ANN, ANN_BOT)
      const note = jest.fn()
      const read = await jsonRead(ANN_BOT)
      later(1)
      await library.update(ANN, ANN_BOT, { published: false })
      await publish(ANN, ANN_BOT)

      await expect(controller.approve(ANN_BOT, read, note)).rejects.toMatchObject({
        response: { code: API_ERROR_CODE.ReviewStale }
      })
      await expect(
        controller.saveReviewSettings({
          basedOn: null,
          unpaid: false,
          unpaidUpdates: false,
          paid: false,
          paidUpdates: false,
          rules: []
        })
      ).rejects.toMatchObject({ response: { code: API_ERROR_CODE.ReviewSettingsStale } })

      await controller.approve(ANN_BOT, await jsonRead(ANN_BOT), note)
      await setReview({ unpaid: false, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
      later(1)
      await library.updateSnapshot(ANN, ANN_BOT)
      const looked = await controller.approve(ANN_BOT, await jsonRead(ANN_BOT), note)
      expect(note).toHaveBeenCalledWith({ looked: true })
      expect(
        auditedOf(route('approve'))?.of({
          params: { botId: ANN_BOT },
          body: undefined,
          answer: looked,
          note: { looked: true }
        })
      ).toMatchObject({ change: { looked: true } })
    })

    it('answer 404 for an id that is none, a bot or a user that is not there, and 409 where a bot cannot be decided on or a tag is gone', async () => {
      const note = jest.fn()
      expect(() => controller.approve('not-an-id', { snapshotId: null, decidedAt: null }, note)).toThrow(
        NotFoundException
      )
      await expect(controller.approve(randomUUID(), { snapshotId: null, decidedAt: null }, note)).rejects.toThrow(
        NotFoundException
      )
      await expect(controller.preview(randomUUID())).rejects.toThrow(NotFoundException)
      await expect(controller.previewRuns(randomUUID())).rejects.toThrow(NotFoundException)
      await expect(controller.userReview(randomUUID())).rejects.toThrow(NotFoundException)
      await expect(controller.userReview('not-an-id')).rejects.toThrow(NotFoundException)

      // A bot that was never asked to wait cannot be approved or rejected
      await publish(BOB, BOB_BOT)
      await expect(controller.approve(BOB_BOT, await jsonRead(BOB_BOT), note)).rejects.toMatchObject({
        response: { code: API_ERROR_CODE.ReviewNotWaiting }
      })
      await expect(
        controller.reject(BOB_BOT, { reason: 'No', ...(await jsonRead(BOB_BOT)) }, note)
      ).rejects.toBeInstanceOf(ConflictException)
      // A tag that is not there refuses the settings with its own code
      await expect(
        controller.saveReviewSettings({
          basedOn: null,
          unpaid: false,
          unpaidUpdates: false,
          paid: false,
          paidUpdates: false,
          rules: [{ tagIds: [randomUUID()], review: true, reviewUpdates: false }]
        })
      ).rejects.toMatchObject({ response: { code: API_ERROR_CODE.ReviewRuleTagMissing } })
    })

    it('read a bot as everyone would, with its runs, and say which value holds for a user', async () => {
      await setReview({ unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
      await publish(ANN, ANN_BOT)

      expect(await controller.preview(ANN_BOT)).toMatchObject({ id: ANN_BOT, name: 'Ann news' })
      expect(await controller.previewRuns(ANN_BOT)).toEqual({ runs: [], hidden: false })
      expect(await controller.userReview(ANN)).toMatchObject({ review: true, basis: REVIEW_BASIS.Unpaid, rule: null })
    })
  })

  describe('the updates of a bot in the library (I-199)', () => {
    const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64')
    /** The review as the two checkboxes of each value say it. */
    const reviewing = (change: {
      first?: boolean
      updates?: boolean
      paidFirst?: boolean
      paidUpdates?: boolean
    }): ReturnType<typeof setReview> =>
      setReview({
        unpaid: change.first ?? false,
        unpaidUpdates: change.updates ?? false,
        paid: change.paidFirst ?? false,
        paidUpdates: change.paidUpdates ?? false,
        rules: []
      })
    const saveTags = saveTagsOf
    const profileOf = async (userId = ANN, botId = ANN_BOT): Promise<BotProfile> => {
      const found = await library.profileOf(userId, botId)
      if (!found.ok) throw new Error('no profile')
      return found.value
    }
    const publicTags = async (botId = ANN_BOT): Promise<string[] | null> =>
      (await library.publicBot(botId))?.tags ?? null
    const snapshots = (botId = ANN_BOT): Promise<{ status: string; number: number }[]> =>
      database.botSnapshot.findMany({
        where: { botId },
        orderBy: { number: 'asc' },
        select: { status: true, number: true }
      })

    it.each([
      [false, false],
      [false, true],
      [true, false],
      [true, true]
    ])(
      'has the first publishing reviewed %s and the updates reviewed %s, for the users without a paid plan',
      async (first, updates) => {
        await reviewing({ first, updates })

        await publish(ANN, ANN_BOT)
        expect(await publicTags()).toEqual(first ? null : [])
        // The user is told whether an admin would read what the next press makes
        expect(await profileOf()).toMatchObject({ reviewRequired: first || updates })
        if (first) await approve(ANN_BOT)
        await saveTags(ANN, ANN_BOT, ['new'])
        const pressed = await library.updateSnapshot(ANN, ANN_BOT)

        expect(pressed).toMatchObject({ ok: true })
        // An update waits where the updates are reviewed, and the snapshot that is public stays public
        expect(await publicTags()).toEqual(updates ? [] : ['new'])
        expect(await profileOf()).toMatchObject({
          public: true,
          snapshot: { waitingAt: updates ? now.toISOString() : null, differences: [] }
        })
        expect((await snapshots()).map(({ status }) => status)).toEqual(
          updates ? ['public', 'waiting'] : ['earlier', 'public']
        )
      }
    )

    it.each([
      [false, false],
      [false, true],
      [true, false],
      [true, true]
    ])('has the same four combinations for a user with a paid plan: first %s, updates %s', async (first, updates) => {
      paid.add(ANN)
      await reviewing({ paidFirst: first, paidUpdates: updates, first: !first, updates: !updates })

      await publish(ANN, ANN_BOT)
      expect(await publicTags()).toEqual(first ? null : [])
      if (first) await approve(ANN_BOT)
      await saveTags(ANN, ANN_BOT, ['new'])
      await library.updateSnapshot(ANN, ANN_BOT)

      expect(await publicTags()).toEqual(updates ? [] : ['new'])
    })

    it('has the same four combinations by a rule with tags, which gives both values at once and stands above the plan', async () => {
      const vip = await tag('VIP')
      await database.userTagAssignment.create({ data: { userId: ANN, tagId: vip, createdAt: START } })
      let index = 0
      for (const [first, updates] of [
        [false, false],
        [false, true],
        [true, false],
        [true, true]
      ] as const) {
        await setReview({
          unpaid: !first,
          unpaidUpdates: !updates,
          paid: false,
          paidUpdates: false,
          rules: [{ tagIds: [vip], review: first, reviewUpdates: updates }]
        })
        // Each bot has a first publishing of its own
        index += 1
        const id = `00000000-0000-4000-8000-0000000000e${String(index)}`
        await bots.create(bot(id, ANN, `Bot ${String(index)}`), 10)
        await publish(ANN, id)
        expect(await publicTags(id)).toEqual(first ? null : [])
        if (first) await approve(id)
        await saveTags(ANN, id, ['new'])
        await library.updateSnapshot(ANN, id)
        expect(await publicTags(id)).toEqual(updates ? [] : ['new'])
      }
    })

    it('counts the first publishing for each bot: a new bot of a user whose bot was public is a first publishing again', async () => {
      await reviewing({ first: true, updates: false })
      await publish(ANN, ANN_BOT)
      await approve(ANN_BOT)
      await bots.create(bot('00000000-0000-4000-8000-0000000000a2', ANN, 'Second'), 10)

      expect(await publish(ANN, '00000000-0000-4000-8000-0000000000a2')).toMatchObject({
        ok: true,
        value: { review: BOT_REVIEW_STATE.Waiting, public: false }
      })
    })

    it('keeps a bot that waits or was rejected in its first publishing, so that its update is never the way past the first review', async () => {
      await reviewing({ first: true, updates: false })
      await publish(ANN, ANN_BOT)

      // Pressing "Update" on a bot whose first publishing waits is refused: one snapshot waits at a time (I-211)
      expect(await library.updateSnapshot(ANN, ANN_BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.UpdateWaits })
      expect((await snapshots()).map(({ status }) => status)).toEqual(['waiting'])
      await admin.reject(ANN_BOT, 'No', await readNow(ANN_BOT))
      expect(await library.updateSnapshot(ANN, ANN_BOT)).toMatchObject({
        ok: true,
        value: { review: BOT_REVIEW_STATE.Waiting, public: false }
      })
      expect(await publicTags()).toBeNull()
      expect((await snapshots()).map(({ status }) => status)).toEqual(['waiting'])
    })

    it('leaves the public snapshot public while an update waits, and tells the admin what differs, and the user only that an admin reads it', async () => {
      await reviewing({ first: false, updates: true })
      await publish(ANN, ANN_BOT)
      expect(await profileOf()).toMatchObject({ reviewRequired: true })
      await library.update(ANN, ANN_BOT, { description: 'Old words' })
      await library.updateSnapshot(ANN, ANN_BOT)
      await approve(ANN_BOT)
      notifier.admins.length = 0
      await saveTags(ANN, ANN_BOT, ['new'])
      await library.update(ANN, ANN_BOT, { description: 'New words' })
      later(1)

      const pressed = await library.updateSnapshot(ANN, ANN_BOT)

      expect(pressed).toMatchObject({ ok: true, value: { public: true, review: 'approved' } })
      expect(await library.publicBot(ANN_BOT)).toMatchObject({ tags: [], description: 'Old words' })
      expect(notifier.admins).toHaveLength(1)
      const [listed] = (await admin.search({ show: ADMIN_BOTS_LIBRARY_SHOW.Waiting })).bots
      expect(listed).toMatchObject({
        botId: ANN_BOT,
        state: 'public',
        review: { waitingAt: now.toISOString(), differences: ['tags', 'description'] }
      })
      // The admin reads the snapshot that waits, and the public one is not that
      expect(await admin.preview(ANN_BOT)).toMatchObject({ tags: ['new'], description: 'New words' })
      expect((await admin.search({})).statistics).toMatchObject({ waiting: 1, public: 1 })
      // The user reads nothing of the rule, only that the update waits
      expect(JSON.stringify(await profileOf())).not.toMatch(/basis|rule|unpaid|paid/)
    })

    it('approves exactly the snapshot that was read: an update taken back and made again is another one, and the old read is refused', async () => {
      await reviewing({ first: false, updates: true })
      await publish(ANN, ANN_BOT)
      await saveTags(ANN, ANN_BOT, ['one'])
      await library.updateSnapshot(ANN, ANN_BOT)
      const read = await readNow(ANN_BOT)
      later(1)
      expect(await library.takeBackUpdate(ANN, ANN_BOT)).toMatchObject({ ok: true })
      await saveTags(ANN, ANN_BOT, ['two'])
      await library.updateSnapshot(ANN, ANN_BOT)

      expect(await admin.approve(ANN_BOT, read)).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.Stale })
      expect((await snapshots()).map(({ status }) => status)).toEqual(['public', 'waiting'])
      expect(await admin.approve(ANN_BOT, await readNow(ANN_BOT))).toMatchObject({ ok: true, value: { changed: true } })

      expect(await publicTags()).toEqual(['two'])
      // The public one that was replaced stays as an earlier one, which says only which runs were made with published settings
      expect((await snapshots()).map(({ status }) => status)).toEqual(['earlier', 'public'])
    })

    it('rejects what the admin read and nothing else: an update that was taken back and made again is not dropped unread', async () => {
      await reviewing({ first: false, updates: true })
      await publish(ANN, ANN_BOT)
      await saveTags(ANN, ANN_BOT, ['one'])
      await library.updateSnapshot(ANN, ANN_BOT)
      const read = await readNow(ANN_BOT)
      await library.takeBackUpdate(ANN, ANN_BOT)
      await saveTags(ANN, ANN_BOT, ['two'])
      await library.updateSnapshot(ANN, ANN_BOT)

      expect(await admin.reject(ANN_BOT, 'No', read)).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.Stale })

      expect((await snapshots()).map(({ status }) => status)).toEqual(['public', 'waiting'])
      expect(await admin.preview(ANN_BOT)).toMatchObject({ tags: ['two'] })
      expect(notifier.told).toEqual([])
    })

    it('rejects an update with a reason and leaves the public snapshot public, and the user reads the reason until they update again', async () => {
      await reviewing({ first: false, updates: true })
      await publish(ANN, ANN_BOT)
      await saveTags(ANN, ANN_BOT, ['new'])
      await library.updateSnapshot(ANN, ANN_BOT)
      notifier.told.length = 0

      const rejected = await admin.reject(ANN_BOT, 'Not about news', await readNow(ANN_BOT))

      expect(rejected).toMatchObject({ ok: true, value: { changed: true } })
      expect(await publicTags()).toEqual([])
      expect(await profileOf()).toMatchObject({
        public: true,
        snapshot: { waitingAt: null, rejectedReason: 'Not about news', differences: ['tags'] }
      })
      expect(notifier.told).toEqual([
        expect.objectContaining({
          kind: NOTIFICATION_KIND.BotLibraryRejected,
          params: { botName: 'Ann news', reason: 'Not about news' }
        })
      ])
      // The bot is still approved or not asked: a rejected update is not a rejected bot
      expect(await profileOf()).toMatchObject({ review: BOT_REVIEW_STATE.None })
      await library.updateSnapshot(ANN, ANN_BOT)
      expect(await profileOf()).toMatchObject({ snapshot: { rejectedReason: null, waitingAt: now.toISOString() } })
    })

    it('makes a new snapshot of a bot that was taken out and published again, and starts its history anew, under each of the two values', async () => {
      await reviewing({ first: false, updates: false })
      await publish(ANN, ANN_BOT)
      await saveTags(ANN, ANN_BOT, ['new'])
      await library.updateSnapshot(ANN, ANN_BOT)
      expect((await snapshots()).map(({ status }) => status)).toEqual(['earlier', 'public'])

      await library.update(ANN, ANN_BOT, { published: false })
      expect(await snapshots()).toEqual([])
      expect(await publicTags()).toBeNull()
      await publish(ANN, ANN_BOT)

      expect(await publicTags()).toEqual(['new'])
      expect((await snapshots()).map(({ status }) => status)).toEqual(['public'])

      // Where the updates are reviewed, the bot published again waits and is not public until an admin approves it
      await reviewing({ first: false, updates: true })
      await library.update(ANN, ANN_BOT, { published: false })
      await publish(ANN, ANN_BOT)
      expect(await publicTags()).toBeNull()
      expect(await profileOf()).toMatchObject({ review: BOT_REVIEW_STATE.Waiting, public: false })
      await approve(ANN_BOT)
      expect(await publicTags()).toEqual(['new'])
    })

    it('decides the value when the user asks, and a change of the checkboxes touches no bot that is public or waits', async () => {
      await reviewing({ first: false, updates: true })
      await publish(ANN, ANN_BOT)
      await saveTags(ANN, ANN_BOT, ['new'])
      await library.updateSnapshot(ANN, ANN_BOT)

      await reviewing({ first: false, updates: false })

      expect(await publicTags()).toEqual([])
      expect((await snapshots()).map(({ status }) => status)).toEqual(['public', 'waiting'])
      expect(await admin.approve(ANN_BOT, await readNow(ANN_BOT))).toMatchObject({ ok: true })
      expect(await publicTags()).toEqual(['new'])
    })

    it('is one snapshot that waits when two updates come at once, and of the bot as it was saved when a save comes during one', async () => {
      await reviewing({ first: false, updates: true })
      await publish(ANN, ANN_BOT)
      await saveTags(ANN, ANN_BOT, ['new'])

      const both = await Promise.all([library.updateSnapshot(ANN, ANN_BOT), library.updateSnapshot(ANN, ANN_BOT)])

      // One is taken, the other finds it waiting and is refused: at most one snapshot waits (I-211)
      expect(both.filter(({ ok }) => ok)).toHaveLength(1)
      expect(both.filter((answer) => !answer.ok)).toEqual([{ ok: false, error: PROFILE_FAILURE.UpdateWaits }])
      expect((await snapshots()).map(({ status }) => status)).toEqual(['public', 'waiting'])

      await library.takeBackUpdate(ANN, ANN_BOT)
      await Promise.all([library.updateSnapshot(ANN, ANN_BOT), saveTags(ANN, ANN_BOT, ['during'])])
      const waiting = await database.botSnapshot.findFirstOrThrow({ where: { botId: ANN_BOT, status: 'waiting' } })
      // A snapshot holds the tags of one saved state of the bot, never a mix of two, and what the save left over is told as a difference
      expect([['new'], ['during']]).toContainEqual(waiting.tags)
      expect((await profileOf()).snapshot.differences).toEqual(waiting.tags.includes('during') ? [] : ['tags'])
      expect((await snapshots()).filter(({ status }) => status === 'waiting')).toHaveLength(1)
    })

    it('keeps the file of a picture that was replaced until no snapshot shows it, and then deletes it', async () => {
      await reviewing({ first: false, updates: false })
      await images.set(ANN, ANN_BOT, 'image', JPEG)
      await publish(ANN, ANN_BOT)
      const first = (await database.botProfile.findUniqueOrThrow({ where: { botId: ANN_BOT } })).imageKey ?? ''

      await images.set(ANN, ANN_BOT, 'image', JPEG)

      expect(files.files.has(first)).toBe(true)
      expect(await library.publicBot(ANN_BOT)).toMatchObject({ image: `/api/files/${first}` })
      await library.updateSnapshot(ANN, ANN_BOT)
      expect(files.files.has(first)).toBe(false)
      const second = (await database.botProfile.findUniqueOrThrow({ where: { botId: ANN_BOT } })).imageKey ?? ''
      expect(files.files.has(second)).toBe(true)
      // The picture of a bot that is taken out stays, since its user may publish it again
      await library.update(ANN, ANN_BOT, { published: false })
      expect(files.files.has(second)).toBe(true)
    })

    it('takes the cover image away when a colour is chosen, in the same save, and keeps its file while a snapshot shows it', async () => {
      await reviewing({ first: false, updates: false })
      await images.set(ANN, ANN_BOT, 'cover', JPEG)
      await publish(ANN, ANN_BOT)
      const cover = (await database.botProfile.findUniqueOrThrow({ where: { botId: ANN_BOT } })).coverImageKey ?? ''
      expect(files.files.has(cover)).toBe(true)

      await library.update(ANN, ANN_BOT, { coverColor: 'teal' })

      const profile = await database.botProfile.findUniqueOrThrow({ where: { botId: ANN_BOT } })
      expect(profile).toMatchObject({ coverColor: 'teal', coverImageKey: null })
      // The public snapshot still shows the picture, so the file stays; the update makes the colour public and the file goes
      expect(files.files.has(cover)).toBe(true)
      expect(await library.publicBot(ANN_BOT)).toMatchObject({ coverImage: `/api/files/${cover}`, coverColor: null })
      await library.updateSnapshot(ANN, ANN_BOT)
      expect(files.files.has(cover)).toBe(false)
      expect(await library.publicBot(ANN_BOT)).toMatchObject({ coverImage: null, coverColor: 'teal' })
    })

    it('hides the whole history at once, for a bot that is public and one whose update waits, with no update and no review', async () => {
      await reviewing({ first: false, updates: true })
      await publish(ANN, ANN_BOT)
      await saveTags(ANN, ANN_BOT, ['new'])
      await library.updateSnapshot(ANN, ANN_BOT)

      const hidden = await library.update(ANN, ANN_BOT, { hideRuns: true })

      expect(hidden).toMatchObject({ ok: true, value: { hideRuns: true, snapshot: { waitingAt: now.toISOString() } } })
      expect(await library.publicRuns(ANN_BOT)).toEqual({ runs: [], hidden: true })
      expect(await library.previewRuns(ANN, ANN_BOT)).toEqual({ runs: [], hidden: true })
      expect((await snapshots()).map(({ status }) => status)).toEqual(['public', 'waiting'])
      await library.update(ANN, ANN_BOT, { hideRuns: false })
      expect(await library.publicRuns(ANN_BOT)).toEqual({ runs: [], hidden: false })
    })

    it('takes the author naming at once, as a thing that is not in a snapshot', async () => {
      await reviewing({ first: false, updates: true })
      await publish(ANN, ANN_BOT)
      expect((await library.publicBot(ANN_BOT))?.author).toMatchObject({ name: 'Ann' })

      await library.update(ANN, ANN_BOT, { anonymous: true })
      expect((await library.publicBot(ANN_BOT))?.author).toBeNull()
      await database.user.update({ where: { id: ANN }, data: { name: 'Anna' } })
      await library.update(ANN, ANN_BOT, { anonymous: false })
      expect((await library.publicBot(ANN_BOT))?.author).toMatchObject({ name: 'Anna' })
    })

    it('refuses an update of a bot that is not in the library, and finds none of another user or a deleted one', async () => {
      expect(await library.updateSnapshot(ANN, ANN_BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.NotPublished })
      expect(await library.updateSnapshot(BOB, ANN_BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.NotFound })
      expect(await library.updateSnapshot(ANN, 'x')).toEqual({ ok: false, error: PROFILE_FAILURE.NotFound })
    })
  })

  describe('a channel chosen for the public page (I-243)', () => {
    const channels = [{ destinationId: 'main' }]
    const shown = async (): Promise<string[]> =>
      ((await library.publicBot(ANN_BOT))?.channels ?? []).map(({ id }) => id)

    it('reaches the public with an update that nobody reads, where the review holds for the first publishing alone', async () => {
      await setReview({ unpaid: true, unpaidUpdates: false, paid: true, paidUpdates: false, rules: [] })
      await publish(ANN, ANN_BOT)
      await approve(ANN_BOT)

      expect(await library.update(ANN, ANN_BOT, { channels })).toMatchObject({
        ok: true,
        value: { snapshot: { differences: ['public-channels'] } }
      })
      expect(await shown()).toEqual([])
      await library.updateSnapshot(ANN, ANN_BOT)

      expect(await shown()).toEqual(['main'])
    })

    it('waits for the admin where updates are read: the public one stays as it was, the admin reads the channel and what it differs in, and it shows when they approve', async () => {
      await setReview({ unpaid: false, unpaidUpdates: true, paid: false, paidUpdates: true, rules: [] })
      await publish(ANN, ANN_BOT)
      await library.update(ANN, ANN_BOT, { channels })

      await library.updateSnapshot(ANN, ANN_BOT)

      expect(await shown()).toEqual([])
      const read = await library.reviewOf(ANN_BOT)
      expect(read?.bot.channels.map(({ id }) => id)).toEqual(['main'])
      expect(read?.differences).toEqual(['public-channels'])
      // The admin who decides reads where the button leads, not the address of the service's button, which leads nowhere while the snapshot waits
      expect(read?.bot.channels.map(({ join }) => join)).toEqual(['https://t.me/owner_channel'])

      later(1)
      expect(await approve(ANN_BOT)).toMatchObject({ ok: true })
      expect(await shown()).toEqual(['main'])
    })

    it('is hidden at once while an update that takes it away waits for the admin, and shows again when the admin rejects that update', async () => {
      await setReview({ unpaid: false, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] })
      await publish(ANN, ANN_BOT)
      await library.update(ANN, ANN_BOT, { channels })
      await library.updateSnapshot(ANN, ANN_BOT)
      expect(await shown()).toEqual(['main'])
      await setReview({ unpaid: false, unpaidUpdates: true, paid: false, paidUpdates: true, rules: [] })

      await library.update(ANN, ANN_BOT, { channels: [] })
      expect(await shown()).toEqual([])
      await library.update(ANN, ANN_BOT, { channels })

      // Switching it on again shows it from the snapshot that stands, since the owner chose it once and nobody has read a change to it
      expect(await shown()).toEqual(['main'])
    })

    it('is a change by hand when a channel that was out of live is put back after the snapshot was made, so that no automatic update shows it unread', async () => {
      const store = new PrismaBotsLibraryStore(database)
      const destinations = (mode: string): typeof ownerConfiguration.destinations =>
        ownerConfiguration.destinations.map((destination) => ({ ...destination, mode })) as never
      await library.update(ANN, ANN_BOT, { channels })
      await bots.saveVersion(ANN, ANN_BOT, {
        version: 1,
        configuration: { ...ownerConfiguration, destinations: destinations('test') },
        at: later(1)
      })
      await publish(ANN, ANN_BOT)
      await approve(ANN_BOT)
      const { version } = await database.bot.findUniqueOrThrow({ where: { id: ANN_BOT } })
      expect(await store.changedByHandSince(ANN_BOT, version)).toBe(false)

      await bots.saveVersion(ANN, ANN_BOT, {
        version,
        configuration: { ...ownerConfiguration, destinations: destinations('live') },
        at: later(1)
      })

      expect(await store.changedByHandSince(ANN_BOT, version)).toBe(true)
      expect(await shown()).toEqual([])
    })

    it('is not the channel that was chosen when its destination was given another address, until the update', async () => {
      await publish(ANN, ANN_BOT)
      await library.update(ANN, ANN_BOT, { channels })
      await library.updateSnapshot(ANN, ANN_BOT)
      expect(await shown()).toEqual(['main'])
      await library.update(ANN, ANN_BOT, { channels: [] })
      await bots.saveVersion(ANN, ANN_BOT, {
        version: 1,
        configuration: {
          ...ownerConfiguration,
          destinations: ownerConfiguration.destinations.map((destination) => ({
            ...destination,
            channel: '@another_channel_7'
          }))
        },
        at: later(1)
      })

      await library.update(ANN, ANN_BOT, { channels })

      expect(await shown()).toEqual([])
      await library.updateSnapshot(ANN, ANN_BOT)
      expect(await shown()).toEqual(['main'])
    })

    it('leaves a bot differing from its snapshot only when the public would see a change: another channel, another name, another link', async () => {
      await publish(ANN, ANN_BOT)
      await library.update(ANN, ANN_BOT, { channels })
      await library.updateSnapshot(ANN, ANN_BOT)
      const differences = async (): Promise<string[]> => {
        const profile = await library.profileOf(ANN, ANN_BOT)
        return profile.ok ? profile.value.snapshot.differences : []
      }
      expect(await differences()).toEqual([])

      await library.update(ANN, ANN_BOT, { channels: [{ destinationId: 'main', name: 'The channel' }] })
      expect(await differences()).toEqual(['public-channels'])
    })
  })
})
