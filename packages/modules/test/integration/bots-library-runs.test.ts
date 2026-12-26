import { randomUUID } from 'node:crypto'
import { DIGEST_CHANNEL } from '@quaerentor/contracts'
import { CANDIDATE_FATE, DELIVERY_STATE, RUN_STATE, RUN_TRIGGER } from '@quaerentor/kernel'
import { BotsLibrary } from '../../src/bots-library/application/bots-library.js'
import { PrismaBotsLibraryStore } from '../../src/bots-library/infrastructure/prisma-bots-library-store.js'
import { PrismaLibraryCounts } from '../../src/bots-library/infrastructure/prisma-library-counts.js'
import { PrismaLibraryRuns } from '../../src/bots-library/infrastructure/prisma-library-runs.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { seedSnapshot } from '../support/snapshots.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'
import { NEVER_REVIEWED, RecordingAdminNotices } from '../support/review.js'
import { fakeSources } from '../support/sources-view.js'

const at = new Date('2026-12-24T10:00:00Z')
const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const OTHER = '00000000-0000-4000-8000-0000000000b2'
const CHANNEL = '@secret_channel_77'

const sent = (body: string, id = 1): unknown[] => [{ kind: 'text', body, id }]
const day = (n: number): Date => new Date(Date.UTC(2026, 11, n, 8, 30))

describe('the runs of the bots library (task 25.4)', () => {
  let database: Database
  let drop: () => Promise<void>
  let library: BotsLibrary
  let runs: PrismaLibraryRuns

  /** A run of the bot with the state, the trigger and the day it was made with, and the post its delivery holds. */
  async function addRun(
    n: number,
    change: {
      bot?: string
      version?: number
      trigger?: string
      state?: string
      delivery?: { state?: string; chat?: string; messages?: unknown[]; destinationId?: string } | null
      candidates?: readonly string[]
    } = {}
  ): Promise<string> {
    const id = randomUUID()
    const botId = change.bot ?? BOT
    await database.run.create({
      data: {
        id,
        botId,
        userId: ANN,
        botVersion: change.version ?? 1,
        trigger: change.trigger ?? RUN_TRIGGER.Scheduled,
        state: change.state ?? RUN_STATE.Published,
        stages: {},
        createdAt: day(n),
        updatedAt: day(n)
      }
    })
    const delivery = change.delivery === undefined ? {} : change.delivery
    if (delivery !== null) {
      await database.delivery.create({
        data: {
          runId: id,
          destinationId: delivery.destinationId ?? 'main',
          botId,
          chat: delivery.chat ?? CHANNEL,
          messages: (delivery.messages ?? sent(`Post of day ${String(n)}`)) as never,
          state: delivery.state ?? DELIVERY_STATE.Delivered,
          createdAt: day(n),
          updatedAt: day(n)
        }
      })
    }
    for (const [position, fate] of (change.candidates ?? []).entries()) {
      await database.runCandidate.create({
        data: {
          runId: id,
          position,
          topicId: 't',
          query: 'q',
          title: 'x',
          link: 'https://x.example',
          source: 's',
          summary: '',
          publishedAt: day(n),
          foundBy: [],
          fate
        }
      })
    }
    return id
  }

  const shownDays = async (): Promise<number[]> =>
    ((await library.publicRuns(BOT))?.runs ?? []).map(({ day: shown }) => Number(shown.slice(8, 10)))

  beforeAll(async () => {
    const test = await createTestDatabase('bots_library_runs')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    runs = new PrismaLibraryRuns(database)
    library = new BotsLibrary(
      new PrismaBotsLibraryStore(database),
      new PrismaLibraryCounts(database),
      fakeSources(),
      { now: () => at },
      { available: true, discardUnused: () => Promise.resolve() },
      runs,
      NEVER_REVIEWED,
      new RecordingAdminNotices()
    )
  })

  beforeEach(async () => {
    await database.delivery.deleteMany()
    await database.runCandidate.deleteMany()
    await database.run.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.user.deleteMany()
    await createUser(database, ANN, at)
    await database.user.update({ where: { id: ANN }, data: { name: 'Ann' } })
    const bots = new PrismaBotRepository(database)
    for (const id of [BOT, OTHER]) {
      await bots.create(
        {
          id,
          userId: ANN,
          name: 'News',
          state: 'active',
          runnerGroup: 'default',
          version: 1,
          configuration: {
            ...ownerConfiguration,
            destinations: ownerConfiguration.destinations.map((destination) => ({ ...destination, channel: CHANNEL }))
          },
          tokens: [],
          createdAt: at,
          updatedAt: at
        },
        10
      )
      await database.botProfile.create({
        data: { botId: id, published: true, publishedAt: at, createdAt: at, updatedAt: at }
      })
      await seedSnapshot(database, id, { at })
    }
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  describe('those that published a post', () => {
    it('are the runs of the schedule and of the hand that a channel got, the newest first, at most five', async () => {
      for (const n of [10, 11, 12, 13, 14, 15, 16]) await addRun(n, { trigger: n % 2 === 0 ? 'manual' : 'scheduled' })

      expect(await shownDays()).toEqual([16, 15, 14, 13, 12])
    })

    it('are told by their day, the items they found and took, and the post a channel got', async () => {
      await addRun(12, {
        candidates: [CANDIDATE_FATE.Taken, CANDIDATE_FATE.Taken, CANDIDATE_FATE.OutOfScope, CANDIDATE_FATE.Excluded],
        delivery: { messages: sent(`<b>News</b> from ${CHANNEL}`) }
      })

      expect((await library.publicRuns(BOT))?.runs).toEqual([
        { day: '2026-12-12T00:00:00.000Z', found: 4, taken: 2, post: ['<b>News</b> from [hidden]'], earlier: false }
      ])
    })

    it('hide a channel that another delivery of the run named, which was taken down or never reached', async () => {
      const id = await addRun(12, { delivery: { messages: sent('Read hidden_old_channel1 daily') } })
      await database.delivery.create({
        data: {
          runId: id,
          destinationId: 'second',
          botId: BOT,
          chat: '@hidden_old_channel1',
          messages: [],
          state: DELIVERY_STATE.Deleted,
          createdAt: day(12),
          updatedAt: day(12)
        }
      })

      expect((await library.publicRuns(BOT))?.runs[0]?.post).toEqual(['Read [hidden] daily'])
    })

    it('are the runs of the bot that is asked, and no other bot’s', async () => {
      await addRun(12, { bot: OTHER })

      expect(await shownDays()).toEqual([])
    })

    it('hold the first destination’s post, and one that was delivered in part shows what went out', async () => {
      await addRun(12, {
        delivery: {
          state: DELIVERY_STATE.Partly,
          messages: [
            { kind: 'text', body: 'first part', id: 5 },
            { kind: 'text', body: 'never sent' }
          ]
        }
      })

      expect((await library.publicRuns(BOT))?.runs[0]?.post).toEqual(['first part'])
    })
  })

  describe('those that never are', () => {
    it.each([
      ['a preview', { trigger: RUN_TRIGGER.Preview, state: RUN_STATE.Previewed, delivery: null }],
      ['a preview that is published', { trigger: RUN_TRIGGER.Preview }],
      ['a test run', { trigger: RUN_TRIGGER.Test }],
      ['a test of a channel', { trigger: RUN_TRIGGER.ChannelTest }],
      ['a post that waits for review', { state: RUN_STATE.AwaitingReview, delivery: null }],
      ['a post that was discarded', { state: RUN_STATE.Discarded, delivery: null }],
      ['a post that expired', { state: RUN_STATE.Expired, delivery: null }],
      ['a run that found nothing worth a post', { state: RUN_STATE.Rejected, delivery: null }],
      ['a run that failed', { state: RUN_STATE.Failed, delivery: null }],
      ['a run that reached no channel', { state: RUN_STATE.NotDelivered, delivery: { state: DELIVERY_STATE.Failed } }],
      ['a run that is on its way', { state: RUN_STATE.Publishing, delivery: { state: DELIVERY_STATE.Pending } }],
      ['a run that was skipped', { state: RUN_STATE.Skipped, delivery: null }],
      ['a post taken down', { delivery: { state: DELIVERY_STATE.Deleted } }],
      ['a post that went to the private chat of a digest', { delivery: { chat: DIGEST_CHANNEL } }],
      ['a post whose messages were never sent', { delivery: { messages: [{ kind: 'text', body: 'unsent' }] } }],
      [
        'a post that is a picture only',
        { delivery: { messages: [{ kind: 'photo', body: 'https://a.example/p?k=1', id: 3 }] } }
      ]
    ])('is not %s', async (_kind, change) => {
      await addRun(12, change)

      expect(await shownDays()).toEqual([])
    })

    it('are skipped without hiding the runs that came before them', async () => {
      await addRun(10)
      for (const n of [11, 12, 13]) await addRun(n, { delivery: { state: DELIVERY_STATE.Deleted } })
      await addRun(14, { trigger: RUN_TRIGGER.Test })

      expect(await shownDays()).toEqual([10])
    })

    it('are told of nothing for a bot that is not public, its owner too', async () => {
      await addRun(12)
      await database.botProfile.update({ where: { botId: BOT }, data: { published: false } })
      expect(await library.publicRuns(BOT)).toBeNull()
      await database.botProfile.update({ where: { botId: BOT }, data: { published: true, blockedAt: at } })
      expect(await library.publicRuns(BOT)).toBeNull()
      await database.botProfile.update({ where: { botId: BOT }, data: { blockedAt: null } })
      await database.bot.update({ where: { id: BOT }, data: { deletedAt: at } })
      expect(await library.publicRuns(BOT)).toBeNull()
    })
  })

  describe('the date of the last run', () => {
    const lastOf = async (): Promise<string | null | undefined> => (await library.publicBot(BOT))?.lastRunAt

    it('is none for a bot that never ran', async () => {
      expect(await lastOf()).toBeNull()
    })

    it('is the day of the newest finished run of the schedule or of the hand, whatever became of its post', async () => {
      await addRun(10)
      await addRun(14, { state: RUN_STATE.Failed, trigger: RUN_TRIGGER.Manual, delivery: null })
      await addRun(12, { state: RUN_STATE.Rejected, delivery: null })

      expect(await lastOf()).toBe('2026-12-14T00:00:00.000Z')
    })

    it.each([
      ['a preview', { trigger: RUN_TRIGGER.Preview, state: RUN_STATE.Previewed }],
      ['a test run', { trigger: RUN_TRIGGER.Test }],
      ['a test of a channel', { trigger: RUN_TRIGGER.ChannelTest }],
      ['a run that is on its way', { state: RUN_STATE.Writing }],
      ['a run refused at its start', { state: RUN_STATE.Skipped }]
    ])('is not that of %s', async (_kind, change) => {
      await addRun(10, { delivery: null })
      await addRun(20, { ...change, delivery: null })

      expect(await lastOf()).toBe('2026-12-10T00:00:00.000Z')
    })

    it('is of each bot asked, in one question', async () => {
      await addRun(11)
      await addRun(13, { bot: OTHER })

      expect(await runs.lastRunOf([BOT, OTHER, randomUUID()])).toEqual(
        new Map([
          [BOT, day(11)],
          [OTHER, day(13)]
        ])
      )
      expect((await runs.lastRunOf([])).size).toBe(0)
    })
  })

  describe('only the runs made with published settings (I-199)', () => {
    /** Saves the bot again with a change, as a version of its own, and gives its number. */
    async function save(version: number, change: Record<string, unknown>): Promise<void> {
      await database.botVersion.create({
        data: { botId: BOT, version, configuration: { ...ownerConfiguration, ...change } as never, createdAt: at }
      })
      await database.bot.update({ where: { id: BOT }, data: { version } })
    }
    const update = async (status: 'public' | 'waiting' = 'public'): Promise<void> => {
      // What "Update in the library" does to the snapshots, for a test of what the runs read of them
      if (status === 'public') {
        await database.botSnapshot.updateMany({
          where: { botId: BOT, status: 'public' },
          data: { status: 'earlier', settings: {}, sources: [], name: '', tags: [], tagKeys: [], description: '' }
        })
      }
      await seedSnapshot(database, BOT, { status, at: new Date(at.getTime() + 1000) })
    }

    it('shows the runs of the settings that were published, and not those of settings that were not', async () => {
      await addRun(10)
      await save(2, { description: 'A new thing the bot gathers' })
      await addRun(11, { version: 2 })

      expect(await shownDays()).toEqual([10])
      expect((await library.publicBot(BOT))?.lastRunAt).toBe('2026-12-10T00:00:00.000Z')
    })

    it('counts a version that differs in what the public does not see as the same settings', async () => {
      await addRun(10)
      const channel = '@another_channel_1'
      await save(2, {
        reviewBeforePublishing: true,
        destinations: ownerConfiguration.destinations.map((destination) => ({ ...destination, channel }))
      })
      await addRun(11, { version: 2 })

      expect(await shownDays()).toEqual([11, 10])
      expect((await library.publicBot(BOT))?.lastRunAt).toBe('2026-12-11T00:00:00.000Z')
    })

    it('shows the runs of the settings that the update published, and marks those of the earlier snapshot, which a page is not left empty without', async () => {
      await addRun(10)
      await save(2, { description: 'A new thing the bot gathers' })
      await addRun(11, { version: 2 })
      await update()

      const shown = (await library.publicRuns(BOT))?.runs ?? []

      expect(shown.map(({ day: shownDay, earlier }) => [shownDay.slice(8, 10), earlier])).toEqual([
        ['11', false],
        ['10', true]
      ])
      expect((await library.publicBot(BOT))?.lastRunAt).toBe('2026-12-11T00:00:00.000Z')
    })

    it('does not show the runs of an update that waits for an admin, and takes the day of the last run only from published settings', async () => {
      await save(2, { description: 'A new thing the bot gathers' })
      await addRun(10)
      await addRun(12, { version: 2 })
      await update('waiting')

      expect(await shownDays()).toEqual([10])
      expect((await library.publicBot(BOT))?.lastRunAt).toBe('2026-12-10T00:00:00.000Z')
      expect(await runs.lastRunOf([BOT])).toEqual(new Map([[BOT, day(10)]]))
    })

    it('counts the run by the version its post was written for again, when that is another', async () => {
      await save(2, { description: 'A new thing the bot gathers' })
      const id = await addRun(10, { version: 1 })
      await database.run.update({ where: { id }, data: { stages: { publishing: { postVersion: 2 } } } })

      expect(await shownDays()).toEqual([])
    })

    it('does not show the runs made with a source of the search that was not published, and shows them after the update', async () => {
      await addRun(10)
      const feed = {
        id: 'new-feed',
        kind: 'rss',
        enabled: true,
        maxCandidates: 10,
        feeds: [{ domain: 'new.example', url: 'https://new.example/rss' }]
      }
      await save(2, {
        sources: { ...ownerConfiguration.sources, sources: [...ownerConfiguration.sources.sources, feed] }
      })
      await addRun(11, { version: 2 })

      expect(await shownDays()).toEqual([10])
      await update()
      expect(await shownDays()).toEqual([11, 10])
    })

    /** The next version of the bot with the settings it had and the sources that stand beside them (I-202), by the author. */
    async function saveSources(
      version: number,
      sources: readonly { kind: string; address: string; private: boolean }[],
      author = 'service'
    ): Promise<void> {
      const newest = await database.botVersion.findUniqueOrThrow({
        where: { botId_version: { botId: BOT, version: version - 1 } }
      })
      await database.botVersion.create({
        data: {
          botId: BOT,
          version,
          configuration: newest.configuration as never,
          createdAt: at,
          author,
          sources: [...sources],
          changes: ['sources']
        }
      })
      await database.bot.update({ where: { id: BOT }, data: { version } })
    }
    const site = { kind: 'outlet', address: 'found.example', private: false }

    it('shows the run that found a site, which was made without it, and not the runs made with it until the update (I-202)', async () => {
      await addRun(10)
      await addRun(11)
      // The run of the 11th found the site: the bot has a version of the service for it, and the runs after that took it
      await saveSources(2, [site])
      await addRun(12, { version: 2 })
      await addRun(13, { version: 2 })

      expect(await shownDays()).toEqual([11, 10])
      expect((await library.publicBot(BOT))?.lastRunAt).toBe('2026-12-11T00:00:00.000Z')
      expect(await runs.lastRunOf([BOT])).toEqual(new Map([[BOT, day(11)]]))

      await update()

      expect(await shownDays()).toEqual([13, 12, 11, 10])
      expect(await runs.lastRunOf([BOT])).toEqual(new Map([[BOT, day(13)]]))
    })

    it('counts the sites that an erased run took away as a change of the sources: the runs made while they were there are not shown', async () => {
      await addRun(10)
      await saveSources(2, [site])
      await addRun(11, { version: 2 })
      await saveSources(3, [])
      await addRun(12, { version: 3 })

      expect(await shownDays()).toEqual([12, 10])
    })

    it('counts the mark "private" of a source as a change of the sources, and a new name or picture as none', async () => {
      await saveSources(2, [site], 'user')
      await update()
      await addRun(10, { version: 2 })
      // A version of a new name or picture: the settings and the sources are those of the version before
      await saveSources(3, [site], 'user')
      await addRun(11, { version: 3 })
      expect(await shownDays()).toEqual([11, 10])

      await saveSources(4, [{ ...site, private: true }], 'user')
      await addRun(12, { version: 4 })
      expect(await shownDays()).toEqual([11, 10])
    })

    it('counts a run only when the version its post was written again for is published too', async () => {
      await save(2, { description: 'A new thing the bot gathers' })
      const id = await addRun(10, { version: 1 })
      await database.run.update({ where: { id }, data: { stages: { publishing: { postVersion: 2 } } } })
      // The run took a published version and its post was rewritten with an unpublished one: not shown
      expect(await shownDays()).toEqual([])
      expect(await runs.lastRunOf([BOT])).toEqual(new Map())

      await update()
      expect(await shownDays()).toEqual([10])
    })

    it('counts how many posts since the publishing are not shown, for the owner to be told', async () => {
      await addRun(10)
      await save(2, { description: 'A new thing the bot gathers' })
      await addRun(11, { version: 2 })
      await addRun(12, { version: 2 })

      expect(await runs.hiddenCount(BOT, day(1))).toBe(2)
      expect(await runs.hiddenCount(BOT, day(12))).toBe(1)
      await update()
      expect(await runs.hiddenCount(BOT, day(1))).toBe(0)
    })

    it('shows none of the history when its author hides it, and the day of the last run stays', async () => {
      await addRun(10)
      await database.botProfile.update({ where: { botId: BOT }, data: { hideRuns: true } })

      expect(await library.publicRuns(BOT)).toEqual({ runs: [], hidden: true })
      expect((await library.publicBot(BOT))?.lastRunAt).toBe('2026-12-10T00:00:00.000Z')
      await database.botProfile.update({ where: { botId: BOT }, data: { hideRuns: false } })
      expect(await shownDays()).toEqual([10])
    })

    describe('filtered before the newest are taken (I-209)', () => {
      /** Adds the runs of the days from `first` to `last`, as `change` says; more than a month of days, which only their order tells apart. */
      const addRuns = async (first: number, last: number, change: Parameters<typeof addRun>[1] = {}): Promise<void> => {
        for (let n = first; n <= last; n++) await addRun(n, change)
      }

      it('shows the five older runs of published settings under more than 40 newer ones of settings that are not published', async () => {
        await addRuns(1, 6)
        await save(2, { description: 'A new thing the bot gathers' })
        await addRuns(7, 52, { version: 2 })

        expect(await shownDays()).toEqual([6, 5, 4, 3, 2])
        expect((await library.publicBot(BOT))?.lastRunAt).toBe('2026-12-06T00:00:00.000Z')
        expect(await runs.lastRunOf([BOT])).toEqual(new Map([[BOT, day(6)]]))
      })

      it('shows the five older runs under more than 40 newer ones whose post was taken down', async () => {
        await addRuns(1, 6)
        await addRuns(7, 52, { delivery: { state: DELIVERY_STATE.Deleted } })

        expect(await shownDays()).toEqual([6, 5, 4, 3, 2])
      })

      it('shows the older runs under more than 40 newer ones of both kinds, mixed', async () => {
        await addRuns(1, 4)
        await save(2, { description: 'A new thing the bot gathers' })
        for (let n = 5; n <= 50; n++) {
          await addRun(n, n % 2 === 0 ? { version: 2 } : { delivery: { state: DELIVERY_STATE.Deleted } })
        }

        expect(await shownDays()).toEqual([4, 3, 2, 1])
      })

      it('marks a shown run of an earlier snapshot, as before, when the newer runs are hidden', async () => {
        await addRun(1)
        await save(2, { description: 'A new thing the bot gathers' })
        await addRun(2, { version: 2 })
        await update()
        await save(3, { description: 'Yet another thing' })
        await addRuns(3, 50, { version: 3 })

        expect(
          ((await library.publicRuns(BOT))?.runs ?? []).map(({ day: shown, earlier }) => [shown.slice(8, 10), earlier])
        ).toEqual([
          ['02', false],
          ['01', true]
        ])
      })

      it('shows the five older runs when the post of the newer ones was written again for a version that is not published', async () => {
        await addRuns(1, 6)
        await save(2, { description: 'A new thing the bot gathers' })
        for (let n = 7; n <= 52; n++) {
          const id = await addRun(n)
          await database.run.update({ where: { id }, data: { stages: { publishing: { postVersion: 2 } } } })
        }

        expect(await shownDays()).toEqual([6, 5, 4, 3, 2])
      })

      it('marks a run as of an earlier snapshot when only the version its post was written again for is not the one shown', async () => {
        await addRun(1)
        await save(2, { description: 'A new thing the bot gathers' })
        await update()
        // Started with the version of the earlier snapshot, its post written again for the one shown
        const id = await addRun(2, { version: 1 })
        await database.run.update({ where: { id }, data: { stages: { publishing: { postVersion: 2 } } } })

        expect(
          ((await library.publicRuns(BOT))?.runs ?? []).map(({ day: shown, earlier }) => [shown.slice(8, 10), earlier])
        ).toEqual([
          ['02', true],
          ['01', true]
        ])
      })

      it('ignores a version of the post that is not a number, and hides one that is a number of no version', async () => {
        const text = await addRun(1)
        await database.run.update({ where: { id: text }, data: { stages: { publishing: { postVersion: 'two' } } } })
        const none = await addRun(2)
        await database.run.update({ where: { id: none }, data: { stages: { publishing: { postVersion: 2.5 } } } })
        const missing = await addRun(3)
        await database.run.update({ where: { id: missing }, data: { stages: { publishing: { postVersion: 9 } } } })

        expect(await shownDays()).toEqual([1])
      })

      it('does not show a run whose version has no record, and shows the run whose second destination holds the post', async () => {
        await addRun(1, { version: 7 })
        const id = await addRun(2, { delivery: { state: DELIVERY_STATE.Deleted } })
        await database.delivery.create({
          data: {
            runId: id,
            destinationId: 'second',
            botId: BOT,
            chat: '@second_channel_1',
            messages: sent('The second one') as never,
            state: DELIVERY_STATE.Delivered,
            createdAt: day(2),
            updatedAt: day(2)
          }
        })

        expect((await library.publicRuns(BOT))?.runs.map(({ post }) => post)).toEqual([['The second one']])
      })

      it('does not show the runs that are hidden, and the count of those hidden holds, whatever their number', async () => {
        await addRuns(1, 3)
        await save(2, { description: 'A new thing the bot gathers' })
        await addRuns(4, 50, { version: 2 })

        expect(await shownDays()).toEqual([3, 2, 1])
        expect(await runs.hiddenCount(BOT, day(1))).toBe(47)
      })

      it('lets the owner see in the preview the five newest runs of the saved settings, under more than 40 of them', async () => {
        await addRuns(1, 6)
        await save(2, { description: 'A new thing the bot gathers' })
        await addRuns(7, 52, { version: 2 })

        const preview = (await library.previewRuns(ANN, BOT))?.runs ?? []

        expect(preview.map(({ day: shown, earlier }) => [shown.slice(0, 10), earlier])).toEqual(
          [52, 51, 50, 49, 48].map((n) => [day(n).toISOString().slice(0, 10), false])
        )
      })
    })

    it('lets the owner see in the preview the runs of the settings as they are saved', async () => {
      await addRun(10)
      await save(2, { description: 'A new thing the bot gathers' })
      await addRun(11, { version: 2 })

      const preview = (await library.previewRuns(ANN, BOT))?.runs ?? []

      expect(preview.map(({ day: shownDay, earlier }) => [shownDay.slice(8, 10), earlier])).toEqual([
        ['11', false],
        ['10', true]
      ])
    })
  })
})
