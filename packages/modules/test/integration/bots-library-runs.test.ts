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
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'
import { NEVER_REVIEWED, RecordingAdminNotices } from '../support/review.js'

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
        botVersion: 1,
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
      { of: () => Promise.resolve([]) },
      { now: () => at },
      { available: true, remove: () => Promise.resolve(true) },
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
        { day: '2026-12-12T00:00:00.000Z', found: 4, taken: 2, post: ['<b>News</b> from [hidden]'] }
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
})
