import { type BotConfiguration, configurationChanges, TRY_SETTINGS } from '@quaerentor/contracts'
import { RUN_STATE, RUN_TRIGGER } from '@quaerentor/kernel'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { BOT_FAILURE, BotDrafts, Bots } from '../../src/bots/index.js'
import { PrismaBotDraftRepository } from '../../src/bots/infrastructure/prisma-bot-draft-repository.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { LARGE_LIMITS } from '../support/plans/no-limits.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const BEN = { ...ANN, id: '00000000-0000-4000-8000-00000000000b', email: 'ben@example.com' }
// Each run is made a second after the one before, so that the newest is the one that was made last whatever plan the store takes
let now = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => now }

const [main] = ownerConfiguration.destinations
if (main === undefined) throw new Error('the configuration has a destination')

/** The draft of the fixture's settings: a later schedule and one topic more. */
const changed: BotConfiguration = {
  ...ownerConfiguration,
  description: 'A draft of the settings',
  schedule: { times: ['08:00', '18:00'] },
  topics: [...ownerConfiguration.topics, { id: 'trains', name: 'Trains', parts: [], fixedItems: [] }],
  include: [...ownerConfiguration.include, { topicId: 'trains', words: ['train'], queries: ['trains news'] }]
}

/** The draft of a bot's settings (task 21.15) against a real store: what a run takes of it and what publishing it does. */
describe('the draft of a bot’s settings', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: Bots
  let drafts: BotDrafts
  let runs: Runs
  let retentionDays = 365
  let made = 0
  let started = 0
  const botId = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
  const newRunId = (): string => `00000000-0000-4000-8000-${String(1000 + ++started).padStart(12, '0')}`

  beforeAll(async () => {
    const test = await createTestDatabase('bot_drafts')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, now)
    await createUser(database, BEN.id, now)
    const queue = new InMemoryJobQueue()
    const store = new PrismaBotRepository(database)
    const limits = { limitsOf: () => Promise.resolve({ ...LARGE_LIMITS, retentionDays }) }
    bots = new Bots(store, new BotSchedules(queue), clock, () => botId(++made), limits)
    drafts = new BotDrafts(store, new PrismaBotDraftRepository(database), bots, clock)
    runs = new Runs(
      new PrismaRunRepository(database),
      bots,
      queue,
      clock,
      newRunId,
      { pauseAfterFailures: 3 },
      { runsPer24Hours: () => Promise.resolve(100) },
      new RecordingNotifier()
    )
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(() => {
    retentionDays = 365
  })

  /** A new bot of Ann's with the fixture's settings, and the id of it. */
  const newBot = async (): Promise<string> => {
    const created = await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
    if (!created.ok) throw new Error('the bot is made')
    return created.value.id
  }

  /** The draft of a bot, saved over its live version as a first save. */
  const saveFirst = async (id: string, configuration: BotConfiguration = changed): Promise<number> => {
    const live = await bots.read(ANN, id)
    if (!live.ok) throw new Error('the bot exists')
    const saved = await drafts.save(ANN, id, { version: live.value.version, configuration })
    if (!saved.ok || saved.value.draft === null) throw new Error('the draft is saved')
    return saved.value.draft.revision
  }

  /** Ends the unfinished run of a bot, so that the next one may start. */
  const finish = async (id: string): Promise<void> => {
    await database.run.updateMany({ where: { botId: id }, data: { state: RUN_STATE.Previewed } })
  }

  const versionOfLatestRun = async (id: string): Promise<{ botVersion: number; trigger: string }> => {
    const run = await database.run.findFirstOrThrow({
      where: { botId: id },
      orderBy: { createdAt: 'desc' },
      select: { botVersion: true, trigger: true }
    })
    await finish(id)
    now = new Date(now.getTime() + 1000)
    return run
  }

  const configurationOfRun = async (id: string, version: number): Promise<BotConfiguration | null> =>
    bots.configurationOf(id, version)

  it('is kept beside the live settings, which stay the newest version', async () => {
    const id = await newBot()
    const revision = await saveFirst(id)

    const state = await drafts.read(ANN, id)
    if (!state.ok) throw new Error('the draft is read')
    expect(state.value.live.version).toBe(1)
    expect(state.value.live.configuration.schedule.times).toEqual(['07:00', '16:00'])
    expect(state.value.draft).toMatchObject({ revision, baseVersion: 1 })
    expect(state.value.draft?.configuration.schedule.times).toEqual(['08:00', '18:00'])
    expect(state.value.base).toEqual(ownerConfiguration)
    // The draft is no version: the bot's list and its schedule read the live ones
    expect(await database.botVersion.count({ where: { botId: id } })).toBe(1)
    expect((await bots.list(ANN)).find((bot) => bot.id === id)?.version).toBe(1)
  })

  it('is taken by a test run, a preview and a channel test, and by no scheduled run or "run now"', async () => {
    const id = await newBot()
    await saveFirst(id)

    expect((await runs.runNow(ANN, id)).ok).toBe(true)
    expect(await versionOfLatestRun(id)).toEqual({ botVersion: 1, trigger: RUN_TRIGGER.Manual })
    await runs.startScheduled(id)
    expect(await versionOfLatestRun(id)).toEqual({ botVersion: 1, trigger: RUN_TRIGGER.Scheduled })

    const preview = await runs.preview(ANN, id)
    expect(preview.ok && preview.value.botVersion).toBeLessThan(0)
    const { botVersion } = await versionOfLatestRun(id)
    expect((await configurationOfRun(id, botVersion))?.schedule.times).toEqual(['08:00', '18:00'])

    expect((await runs.testChannel(ANN, id, main.id)).ok).toBe(true)
    expect((await versionOfLatestRun(id)).botVersion).toBe(botVersion)

    expect((await runs.test(ANN, id)).ok).toBe(true)
    const test = await versionOfLatestRun(id)
    expect(test).toEqual({ botVersion, trigger: RUN_TRIGGER.Test })
  })

  it('is left for the live settings when the user chooses them', async () => {
    const id = await newBot()
    await saveFirst(id)

    expect((await runs.preview(ANN, id, TRY_SETTINGS.Live)).ok).toBe(true)
    expect((await versionOfLatestRun(id)).botVersion).toBe(1)
    expect((await runs.testChannel(ANN, id, main.id, TRY_SETTINGS.Live)).ok).toBe(true)
    expect((await versionOfLatestRun(id)).botVersion).toBe(1)
    expect((await runs.test(ANN, id, undefined, undefined, TRY_SETTINGS.Live)).ok).toBe(true)
    expect((await versionOfLatestRun(id)).botVersion).toBe(1)
  })

  it('keeps the settings a run took, whatever the draft becomes', async () => {
    const id = await newBot()
    const revision = await saveFirst(id)
    await runs.preview(ANN, id)
    const first = (await versionOfLatestRun(id)).botVersion
    // The same settings are the same version, not one for each run
    await runs.preview(ANN, id)
    expect((await versionOfLatestRun(id)).botVersion).toBe(first)

    const moved = await drafts.save(ANN, id, { revision, configuration: { ...changed, description: 'Another draft' } })
    expect(moved.ok).toBe(true)
    await runs.preview(ANN, id)
    const second = (await versionOfLatestRun(id)).botVersion
    expect(second).toBeLessThan(first)

    const published = await drafts.publish(ANN, id, { revision: revision + 1 })
    expect(published.ok && published.value.version).toBe(2)
    expect((await configurationOfRun(id, first))?.description).toBe('A draft of the settings')
    expect((await configurationOfRun(id, second))?.description).toBe('Another draft')
    // A later run of the live settings takes the version that was published
    await runs.runNow(ANN, id)
    expect((await versionOfLatestRun(id)).botVersion).toBe(2)
  })

  it('takes no more draft once it is discarded', async () => {
    const id = await newBot()
    await saveFirst(id)

    expect((await drafts.discard(ANN, id)).ok).toBe(true)
    expect((await drafts.read(ANN, id)).ok && (await drafts.read(ANN, id))).toMatchObject({ value: { draft: null } })
    expect((await drafts.discard(BEN, id)).ok).toBe(false)
    await runs.preview(ANN, id)
    expect((await versionOfLatestRun(id)).botVersion).toBe(1)
    expect((await bots.read(ANN, id)).ok && (await bots.read(ANN, id))).toMatchObject({
      value: { version: 1, configuration: { schedule: { times: ['07:00', '16:00'] } } }
    })
  })

  it('is published as the next version by the check of a save, the channels staying as they are', async () => {
    const id = await newBot()
    const revision = await saveFirst(id)

    const published = await drafts.publish(ANN, id, { revision })

    expect(published.ok && published.value.version).toBe(2)
    expect(published.ok && published.value.configuration.schedule.times).toEqual(['08:00', '18:00'])
    expect(published.ok && published.value.configuration.destinations).toEqual(ownerConfiguration.destinations)
    const state = await drafts.read(ANN, id)
    expect(state.ok && state.value.draft).toBeNull()
    expect(await database.botDraft.count({ where: { botId: id } })).toBe(0)
  })

  it('is refused by the plan when published, and stays', async () => {
    const id = await newBot()
    const revision = await saveFirst(id, {
      ...changed,
      retention: { enabled: true, days: 30 }
    })
    retentionDays = 14

    const refused = await drafts.publish(ANN, id, { revision })

    expect(refused).toEqual({ ok: false, error: { limit: 'retentionDays' } })
    const state = await drafts.read(ANN, id)
    expect(state.ok && state.value.live.version).toBe(1)
    expect(state.ok && state.value.draft?.revision).toBe(revision)
  })

  it('is not published over a draft that moved on, or discarded meanwhile', async () => {
    const id = await newBot()
    const revision = await saveFirst(id)
    const moved = await drafts.save(ANN, id, { revision, configuration: changed })
    expect(moved.ok).toBe(true)

    expect(await drafts.publish(ANN, id, { revision })).toEqual({ ok: false, error: BOT_FAILURE.DraftStale })
    expect(await drafts.save(ANN, id, { revision, configuration: changed })).toEqual({
      ok: false,
      error: BOT_FAILURE.DraftStale
    })
    // A first save while there is a draft is a save over a draft of another window
    expect(await drafts.save(ANN, id, { version: 1, configuration: changed })).toEqual({
      ok: false,
      error: BOT_FAILURE.DraftStale
    })
    await drafts.discard(ANN, id)
    expect(await drafts.publish(ANN, id, { revision: revision + 1 })).toEqual({
      ok: false,
      error: BOT_FAILURE.NoDraft
    })
    expect((await bots.read(ANN, id)).ok && (await bots.read(ANN, id))).toMatchObject({ value: { version: 1 } })
  })

  it('is not made over a version that is no longer the newest', async () => {
    const id = await newBot()
    const live = await bots.read(ANN, id)
    if (!live.ok) throw new Error('the bot exists')
    await bots.update(ANN, id, { version: 1, configuration: { ...live.value.configuration, itemLimit: 3 } })

    expect(await drafts.save(ANN, id, { version: 1, configuration: changed })).toEqual({
      ok: false,
      error: BOT_FAILURE.StaleVersion
    })
  })

  it('does not write over live settings saved meanwhile unless the user says so, having seen both', async () => {
    const id = await newBot()
    const revision = await saveFirst(id)
    const live = await bots.read(ANN, id)
    if (!live.ok) throw new Error('the bot exists')
    const meanwhile = { ...live.value.configuration, itemLimit: 10 }
    expect((await bots.update(ANN, id, { version: 1, configuration: meanwhile })).ok).toBe(true)

    const state = await drafts.read(ANN, id)
    if (!state.ok || state.value.draft === null || state.value.base === null) throw new Error('the draft is read')
    expect(state.value.live.version).toBe(2)
    expect(state.value.draft.baseVersion).toBe(1)
    // Both changes are told from the settings the draft was made over
    expect(configurationChanges(state.value.base, state.value.draft.configuration).map(({ kind }) => kind)).toContain(
      'schedule'
    )
    expect(configurationChanges(state.value.base, state.value.live.configuration)).toEqual([
      { kind: 'item_limit', from: '30', to: '10' }
    ])

    expect(await drafts.publish(ANN, id, { revision })).toEqual({ ok: false, error: BOT_FAILURE.DraftBehind })
    expect((await bots.read(ANN, id)).ok && (await bots.read(ANN, id))).toMatchObject({ value: { version: 2 } })

    const published = await drafts.publish(ANN, id, { revision, overwrite: true })
    expect(published.ok && published.value.version).toBe(3)
    // The draft was made from the older settings: it brings its own limit back
    expect(published.ok && published.value.configuration.itemLimit).toBe(30)
  })

  it('follows the channels of the bot: one added is there with its template, one removed is gone', async () => {
    const id = await newBot()
    const revision = await saveFirst(id, {
      ...changed,
      destinations: [
        { ...main, template: { ...main.template, header: { ...main.template.header, text: 'Draft {date}' } } }
      ]
    })
    const live = await bots.read(ANN, id)
    if (!live.ok) throw new Error('the bot exists')
    const added = { ...main, id: 'second', channel: '@second_channel', mode: 'test' as const }
    expect(
      (
        await bots.update(ANN, id, {
          version: 1,
          configuration: { ...live.value.configuration, destinations: [main, added] }
        })
      ).ok
    ).toBe(true)

    const withBoth = await drafts.read(ANN, id)
    const channels = withBoth.ok ? withBoth.value.draft?.configuration.destinations : undefined
    expect(channels?.map(({ id: channel, mode }) => [channel, mode])).toEqual([
      ['main', 'live'],
      ['second', 'test']
    ])
    // The draft's template where it has one for the channel, the live one for a channel it never knew
    expect(channels?.[0]?.template.header.text).toBe('Draft {date}')
    expect(channels?.[1]?.template).toEqual(main.template)

    expect(
      (
        await bots.update(ANN, id, {
          version: 2,
          configuration: { ...live.value.configuration, destinations: [added] }
        })
      ).ok
    ).toBe(true)
    const withOne = await drafts.read(ANN, id)
    expect(withOne.ok && withOne.value.draft?.configuration.destinations.map(({ id: channel }) => channel)).toEqual([
      'second'
    ])

    const published = await drafts.publish(ANN, id, { revision, overwrite: true })
    expect(published.ok && published.value.configuration.destinations.map(({ id: channel }) => channel)).toEqual([
      'second'
    ])
  })

  it('is no one else’s: another user finds no draft of the bot', async () => {
    const id = await newBot()
    await saveFirst(id)

    expect(await drafts.read(BEN, id)).toEqual({ ok: false, error: BOT_FAILURE.NotFound })
    expect(await drafts.save(BEN, id, { version: 1, configuration: changed })).toEqual({
      ok: false,
      error: BOT_FAILURE.NotFound
    })
  })

  it('is refused by the store as it is by the facade: a bot that is not the user’s, a version or a revision that has passed', async () => {
    const id = await newBot()
    const store = new PrismaBotDraftRepository(database)
    const at = new Date('2026-12-12T10:00:00Z')

    expect(await store.create(ANN.id, botId(99), { version: 1, configuration: changed, at })).toBe(BOT_FAILURE.NotFound)
    expect(await store.create(BEN.id, id, { version: 1, configuration: changed, at })).toBe(BOT_FAILURE.NotFound)
    expect(await store.create(ANN.id, id, { version: 7, configuration: changed, at })).toBe(BOT_FAILURE.StaleVersion)
    expect(await store.replace(ANN.id, botId(99), { revision: 1, configuration: changed, at })).toBe(
      BOT_FAILURE.NotFound
    )
    expect(await store.replace(ANN.id, id, { revision: 1, configuration: changed, at })).toBe(BOT_FAILURE.DraftStale)
    expect(await store.create(ANN.id, id, { version: 1, configuration: changed, at })).toMatchObject({ revision: 1 })
    expect(await store.create(ANN.id, id, { version: 1, configuration: changed, at })).toBe(BOT_FAILURE.DraftStale)
    expect(await store.find(BEN.id, id)).toBeNull()
    expect(await store.discard(BEN.id, id)).toBe(false)
    expect(await store.discard(ANN.id, id)).toBe(true)
    expect(await store.discard(ANN.id, id)).toBe(false)
  })

  it('is not published by a save that names a revision it does not have, and nothing is written', async () => {
    const id = await newBot()
    await saveFirst(id)
    const live = await bots.read(ANN, id)
    if (!live.ok) throw new Error('the bot exists')

    const refused = await bots.update(ANN, id, { version: 1, configuration: changed }, { draftRevision: 99 })

    expect(refused).toEqual({ ok: false, error: BOT_FAILURE.DraftStale })
    expect(await database.botVersion.count({ where: { botId: id } })).toBe(1)
    expect(await database.botDraft.count({ where: { botId: id } })).toBe(1)
  })

  it('goes with the bot when the bot is erased', async () => {
    const id = await newBot()
    await saveFirst(id)
    await runs.preview(ANN, id)

    await database.run.deleteMany({ where: { botId: id } })
    await database.bot.delete({ where: { id } })

    expect(await database.botDraft.count({ where: { botId: id } })).toBe(0)
    expect(await database.botVersion.count({ where: { botId: id } })).toBe(0)
  })
})
