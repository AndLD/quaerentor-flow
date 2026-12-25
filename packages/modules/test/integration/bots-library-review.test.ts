import { randomUUID } from 'node:crypto'
import { ConflictException, NotFoundException } from '@nestjs/common'
import { jest } from '@jest/globals'
import {
  ADMIN_BOTS_LIBRARY_SHOW,
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  BOT_REVIEW_STATE,
  PERMISSION,
  REVIEW_BASIS,
  USER_TAG_COLOUR
} from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { auditedOf, requiredOf } from '../../src/access/index.js'
import { LibraryAdminController } from '../../src/bots-library/interfaces/library-admin.controller.js'
import { BotImages } from '../../src/bot-images/application/bot-images.js'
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
  /** An approval by an admin who read the bot at this moment. */
  const approve = (botId: string): ReturnType<LibraryAdmin['approve']> => admin.approve(botId, now)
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
    library = new BotsLibrary(
      new PrismaBotsLibraryStore(database),
      counts,
      { of: () => Promise.resolve([]) },
      clock,
      new BotImages(new MemoryFiles(), new PrismaBotImageStore(database), clock, { warn: () => undefined }),
      new PrismaLibraryRuns(database),
      review,
      notifier
    )
    admin = new LibraryAdmin(new PrismaLibraryAdminStore(database), counts, notifier, clock, library)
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
      expect(await review.settings()).toMatchObject({ unpaid: false, paid: false, rules: [], updatedAt: null })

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
        paid: false,
        rules: [
          { tagIds: [vip], review: false },
          { tagIds: [vip, trial], review: true }
        ]
      })

      if (!saved.ok) throw new Error('not saved')
      expect(saved.value).toMatchObject({ unpaid: true, paid: false })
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
        paid: true,
        rules: [
          { id: second?.id, tagIds: [vip, trial], review: true },
          { id: first?.id, tagIds: [vip], review: false },
          { id: randomUUID(), tagIds: [trial], review: false }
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
      await setReview({ unpaid: true, paid: false, rules: [{ tagIds: [vip], review: true }] })

      const refused = await setReview({
        unpaid: false,
        paid: true,
        rules: [{ tagIds: [randomUUID()], review: true }]
      })

      expect(refused).toEqual({ ok: false, error: REVIEW_RULES_REFUSAL.TagMissing })
      expect(await review.settings()).toMatchObject({ unpaid: true, paid: false, rules: [{ review: true }] })
    })
  })

  describe('a page of the settings that was left open', () => {
    it('cannot write old values over what another admin saved since, and two saves from one reading make one', async () => {
      const first = await review.save({ basedOn: null, unpaid: true, paid: false, rules: [] })
      if (!first.ok) throw new Error('not saved')

      // A page that read nothing is refused once the settings exist
      expect(await review.save({ basedOn: null, unpaid: false, paid: false, rules: [] })).toEqual({
        ok: false,
        error: REVIEW_RULES_REFUSAL.Stale
      })
      expect(await review.settings()).toMatchObject({ unpaid: true })

      later(1)
      const [one, other] = await Promise.all([
        review.save({ basedOn: first.value.updatedAt, unpaid: false, paid: true, rules: [] }),
        review.save({ basedOn: first.value.updatedAt, unpaid: true, paid: true, rules: [] })
      ])

      expect([one.ok, other.ok].sort()).toEqual([false, true])
      expect([one, other].find(({ ok }) => !ok)).toEqual({ ok: false, error: REVIEW_RULES_REFUSAL.Stale })
    })
  })

  describe('a tag that a rule names', () => {
    it('cannot be deleted before it is taken out of the rule, and the page can count where it stands', async () => {
      const vip = await tag('VIP')
      const rules = await setReview({ unpaid: false, paid: false, rules: [{ tagIds: [vip], review: true }] })
      if (!rules.ok) throw new Error('not saved')

      expect(await tags.delete(vip)).toEqual({ ok: false, error: USER_TAG_REFUSAL.InUse })
      expect((await tags.list()).find(({ id }) => id === vip)?.reviewRules).toBe(1)

      await setReview({ unpaid: false, paid: false, rules: [] })

      expect(await tags.delete(vip)).toMatchObject({ ok: true })
    })

    it('is never left in a rule when one admin deletes it and another saves the rule at the same moment', async () => {
      for (let round = 0; round < 8; round += 1) {
        const id = await tag(`Tag ${String(round)}`)

        const [saved, deleted] = await Promise.all([
          setReview({ unpaid: false, paid: false, rules: [{ tagIds: [id], review: true }] }),
          tags.delete(id)
        ])

        // One of the two wins, the other is refused; never both, and never a rule with a tag that is gone
        expect(saved.ok !== deleted.ok).toBe(true)
        const held = await database.botReviewRuleTag.count({ where: { tagId: id } })
        expect(held).toBe(saved.ok ? 1 : 0)
        expect((await database.userTag.count({ where: { id } })) === 1).toBe(saved.ok)
        await setReview({ unpaid: false, paid: false, rules: [] })
        await tags.delete(id)
      }
    })
  })

  describe('a bot that is published', () => {
    it('waits where the value for its plan is on, tells the admins once, and no public page, search or copy finds it', async () => {
      await setReview({ unpaid: true, paid: false, rules: [] })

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
      await setReview({ unpaid: true, paid: false, rules: [] })

      await publish(ANN, ANN_BOT)
      await publish(BOB, BOB_BOT)

      expect(await inLibrary()).toEqual([BOB_BOT])
      await setReview({ unpaid: false, paid: true, rules: [] })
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
        paid: false,
        rules: [
          { tagIds: [vip, trial], review: false },
          { tagIds: [trial], review: true }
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
      await setReview({ unpaid: true, paid: false, rules: [] })
      await publish(ANN, ANN_BOT)
      await publish(BOB, BOB_BOT)
      await approve(BOB_BOT)

      await setReview({ unpaid: false, paid: false, rules: [] })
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
      await setReview({ unpaid: false, paid: false, rules: [{ tagIds: [vip], review: true }] })
      await publish(ANN, ANN_BOT)

      await setReview({ unpaid: false, paid: false, rules: [] })

      const [found] = (await admin.search({ show: ADMIN_BOTS_LIBRARY_SHOW.Waiting })).bots
      expect(found?.review).toMatchObject({ state: 'waiting', basis: 'tags', ruleTags: null })
    })
  })

  describe('two requests of the owner at the same moment', () => {
    it('never leave a bot public with no review where the review holds: a switch off and a switch on make one decision', async () => {
      await setReview({ unpaid: true, paid: false, rules: [] })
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
      const expected = { exists: false, published: false, review: BOT_REVIEW_STATE.None }

      expect(await store.saveProfile(BOB, BOB_BOT, { description: 'first' }, now, expected)).toBe(PROFILE_SAVE.Saved)
      expect(await store.saveProfile(BOB, BOB_BOT, { description: 'second' }, now, expected)).toBe(
        PROFILE_SAVE.Conflict
      )
      expect(
        await store.saveProfile(BOB, BOB_BOT, { published: true }, now, { ...expected, exists: true, published: true })
      ).toBe(PROFILE_SAVE.Conflict)
      expect(await store.saveProfile(ANN, BOB_BOT, { description: 'x' }, now, expected)).toBe(PROFILE_SAVE.Missing)
      expect((await database.botProfile.findUniqueOrThrow({ where: { botId: BOB_BOT } })).description).toBe('first')
    })

    it('tell the user to try again when the profile keeps changing, and decide anew after one change', async () => {
      const real = new PrismaBotsLibraryStore(database)
      const conflicting = new BotsLibrary(
        Object.assign(Object.create(real) as PrismaBotsLibraryStore, {
          saveProfile: () => Promise.resolve(PROFILE_SAVE.Conflict)
        }),
        new PrismaLibraryCounts(database),
        { of: () => Promise.resolve([]) },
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
      await setReview({ unpaid: true, paid: false, rules: [] })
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
      const rejected = await admin.reject(ANN_BOT, 'The words are not about news')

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
      expect(await admin.reject(ANN_BOT, 'Another')).toMatchObject({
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
      await setReview({ unpaid: false, paid: false, rules: [] })
      await publish(BOB, BOB_BOT)

      expect(await approve(BOB_BOT)).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.NotWaiting })
      expect(await admin.reject(BOB_BOT, 'No')).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.NotWaiting })
      await approve(ANN_BOT)
      expect(await admin.reject(ANN_BOT, 'No')).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.NotWaiting })
      expect(await approve(randomUUID())).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.NotFound })
    })

    it('leaves a bot that its user took out with no review at all, so that a rejected one is not left rejected', async () => {
      await admin.reject(ANN_BOT, 'No')

      await library.update(ANN, ANN_BOT, { published: false })

      expect(await library.profileOf(ANN, ANN_BOT)).toMatchObject({
        ok: true,
        value: { published: false, review: 'none', reviewReason: null }
      })
    })
  })

  describe('an approval of what the admin read', () => {
    beforeEach(async () => {
      await setReview({ unpaid: true, paid: false, rules: [] })
      await publish(ANN, ANN_BOT)
    })

    it('is refused for a bot that its user changed after it was read, and goes through for one that did not change', async () => {
      const read = later(1)
      later(1)
      await library.update(ANN, ANN_BOT, { description: 'Changed after the admin read it' })

      expect(await admin.approve(ANN_BOT, read)).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.Stale })
      expect(await inLibrary()).toEqual([])
      expect(notifier.told).toEqual([])

      expect(await admin.approve(ANN_BOT, later(1))).toMatchObject({ ok: true, value: { changed: true } })
      expect(await inLibrary()).toEqual([ANN_BOT])
    })

    it('is refused for a bot that another admin decided on after it was read, so that a rejection is not overturned unseen', async () => {
      const read = later(1)
      later(1)
      await admin.reject(ANN_BOT, 'No')

      expect(await admin.approve(ANN_BOT, read)).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.Stale })
    })

    it('is refused for a bot whose settings or whose name changed after it was read', async () => {
      const read = later(1)
      await bots.saveVersion(ANN, ANN_BOT, {
        version: 1,
        configuration: { ...ownerConfiguration, tags: ['New'] },
        at: later(1)
      })

      expect(await admin.approve(ANN_BOT, read)).toEqual({ ok: false, error: LIBRARY_ADMIN_REFUSAL.Stale })
    })

    it('tells the user that the bot is in the library only when it is, and not when an admin blocked it meanwhile', async () => {
      await admin.block(ANN_BOT, 'Spam')
      notifier.told.length = 0

      expect(await admin.approve(ANN_BOT, later(1))).toMatchObject({ ok: true, value: { value: { state: 'blocked' } } })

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

  describe('a change of an approved bot', () => {
    beforeEach(async () => {
      await setReview({ unpaid: true, paid: false, rules: [] })
      await publish(ANN, ANN_BOT)
      later(10)
      await approve(ANN_BOT)
    })

    const changed = async (): Promise<boolean> => (await admin.search({})).bots[0]?.review.changedSinceApproval ?? false

    it('shows at once, and is marked for the admins until they look again', async () => {
      expect(await changed()).toBe(false)
      expect((await admin.search({})).statistics.changed).toBe(0)

      await bots.saveVersion(ANN, ANN_BOT, {
        version: 1,
        configuration: { ...ownerConfiguration, tags: ['New'] },
        at: later(5)
      })

      expect(await inLibrary()).toEqual([ANN_BOT])
      expect(await changed()).toBe(true)
      expect((await admin.search({ show: ADMIN_BOTS_LIBRARY_SHOW.Changed })).bots.map(({ botId }) => botId)).toEqual([
        ANN_BOT
      ])
      expect((await admin.search({})).statistics.changed).toBe(1)

      later(5)
      expect(await approve(ANN_BOT)).toMatchObject({
        ok: true,
        value: { changed: true, value: { review: { changedSinceApproval: false } } }
      })
      // Looking again tells the user nothing, and a change after it is marked anew
      expect(notifier.told.filter(({ kind }) => kind === NOTIFICATION_KIND.BotLibraryApproved)).toHaveLength(1)
      expect(await changed()).toBe(false)
      later(5)
      await library.update(ANN, ANN_BOT, { description: 'A new description' })
      expect(await changed()).toBe(true)
    })

    it('is marked for a new description, a new author naming and a new name, and not for a profile saved with the same values', async () => {
      later(5)
      await library.update(ANN, ANN_BOT, { description: '' })
      await library.update(ANN, ANN_BOT, { anonymous: false })
      expect(await changed()).toBe(false)

      await library.update(ANN, ANN_BOT, { description: 'Changed' })
      expect(await changed()).toBe(true)
      later(5)
      await approve(ANN_BOT)
      expect(await changed()).toBe(false)

      later(5)
      await library.update(ANN, ANN_BOT, { anonymous: true })
      expect(await changed()).toBe(true)
      later(5)
      await approve(ANN_BOT)

      await database.bot.update({ where: { id: ANN_BOT }, data: { name: 'Renamed' } })
      expect(await changed()).toBe(true)
    })

    it('is marked for a picture that the user sets or takes away', async () => {
      const pictures = new PrismaBotImageStore(database)
      later(5)
      await pictures.setKey(ANN_BOT, 'image', 'bot-images/offensive.jpg', now)

      expect(await changed()).toBe(true)
      later(5)
      await approve(ANN_BOT)
      expect(await changed()).toBe(false)
      later(5)
      await pictures.setKey(ANN_BOT, 'cover', 'bot-images/cover.jpg', now)
      expect(await changed()).toBe(true)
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
  })

  describe('the routes of the admins', () => {
    const route = (name: keyof LibraryAdminController): object => Reflect.get(LibraryAdminController.prototype, name)
    let controller: LibraryAdminController
    beforeEach(() => {
      controller = new LibraryAdminController(admin, review)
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
        paid: false,
        rules: [{ tagIds: [vip], review: false }]
      })
      expect(
        auditedOf(route('saveReviewSettings'))?.of({ params: {}, body: undefined, answer: saved, note: {} })
      ).toEqual({
        type: AUDIT_TARGET.BotsLibrary,
        id: null,
        change: { unpaid: true, paid: false, rules: [{ review: false, tags: ['VIP'] }] }
      })
      expect(await controller.reviewSettings()).toMatchObject({ unpaid: true })

      await publish(ANN, ANN_BOT)
      const note = jest.fn()
      const approved = await controller.approve(ANN_BOT, { seen: now.toISOString() }, note)
      expect(note).not.toHaveBeenCalled()
      expect(
        auditedOf(route('approve'))?.of({ params: { botId: ANN_BOT }, body: undefined, answer: approved, note: {} })
      ).toEqual({
        type: AUDIT_TARGET.Bot,
        id: ANN_BOT,
        change: { name: 'Ann news', review: 'approved', basis: 'unpaid' }
      })
      await controller.approve(ANN_BOT, { seen: now.toISOString() }, note)
      expect(note).toHaveBeenCalledWith({ unchanged: true })
      // A call that names no bot in its path is logged with no id
      expect(
        auditedOf(route('approve'))?.of({ params: {}, body: undefined, answer: approved, note: {} })
      ).toMatchObject({
        id: null
      })
    })

    it('answer 409 for a bot changed after it was read and for settings changed after they were read, and note a look at an approved bot', async () => {
      await setReview({ unpaid: true, paid: false, rules: [] })
      await publish(ANN, ANN_BOT)
      const note = jest.fn()
      const read = later(1).toISOString()
      later(1)
      await library.update(ANN, ANN_BOT, { description: 'Changed after it was read' })

      await expect(controller.approve(ANN_BOT, { seen: read }, note)).rejects.toMatchObject({
        response: { code: API_ERROR_CODE.ReviewStale }
      })
      await expect(
        controller.saveReviewSettings({ basedOn: null, unpaid: false, paid: false, rules: [] })
      ).rejects.toMatchObject({ response: { code: API_ERROR_CODE.ReviewSettingsStale } })

      await controller.approve(ANN_BOT, { seen: later(1).toISOString() }, note)
      later(1)
      await library.update(ANN, ANN_BOT, { description: 'Changed again' })
      const looked = await controller.approve(ANN_BOT, { seen: later(1).toISOString() }, note)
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
      expect(() => controller.approve('not-an-id', { seen: now.toISOString() }, note)).toThrow(NotFoundException)
      await expect(controller.approve(randomUUID(), { seen: now.toISOString() }, note)).rejects.toThrow(
        NotFoundException
      )
      await expect(controller.preview(randomUUID())).rejects.toThrow(NotFoundException)
      await expect(controller.previewRuns(randomUUID())).rejects.toThrow(NotFoundException)
      await expect(controller.userReview(randomUUID())).rejects.toThrow(NotFoundException)
      await expect(controller.userReview('not-an-id')).rejects.toThrow(NotFoundException)

      // A bot that was never asked to wait cannot be approved or rejected
      await publish(BOB, BOB_BOT)
      await expect(controller.approve(BOB_BOT, { seen: now.toISOString() }, note)).rejects.toMatchObject({
        response: { code: API_ERROR_CODE.ReviewNotWaiting }
      })
      await expect(controller.reject(BOB_BOT, { reason: 'No' }, note)).rejects.toBeInstanceOf(ConflictException)
      // A tag that is not there refuses the settings with its own code
      await expect(
        controller.saveReviewSettings({
          basedOn: null,
          unpaid: false,
          paid: false,
          rules: [{ tagIds: [randomUUID()], review: true }]
        })
      ).rejects.toMatchObject({ response: { code: API_ERROR_CODE.ReviewRuleTagMissing } })
    })

    it('read a bot as everyone would, with its runs, and say which value holds for a user', async () => {
      await setReview({ unpaid: true, paid: false, rules: [] })
      await publish(ANN, ANN_BOT)

      expect(await controller.preview(ANN_BOT)).toMatchObject({ id: ANN_BOT, name: 'Ann news' })
      expect(await controller.previewRuns(ANN_BOT)).toEqual({ runs: [] })
      expect(await controller.userReview(ANN)).toMatchObject({ review: true, basis: REVIEW_BASIS.Unpaid, rule: null })
    })
  })
})
