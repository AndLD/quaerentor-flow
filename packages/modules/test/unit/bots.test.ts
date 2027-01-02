import { NO_COPIES } from '../support/no-copies.js'
import { BILLING_SETTINGS, NoPaymentGateway, PAYMENT_GATEWAY, TEST_PAYMENT_GATEWAY } from '../../src/billing/index.js'
import { NO_IMAGES } from '../support/no-images.js'
import { NO_GIFTS, NO_MANAGER_NOTICES } from '../support/manager-fakes.js'
import { ONE_JOB_A_STAGE } from '../support/stage-concurrency.js'
import { RequestSecrets } from '../../src/bots/application/request-secrets.js'
import { MemoryRequestSecrets } from '../support/memory-request-secrets.js'
import { keysAre } from '../support/key-check.js'
import 'reflect-metadata'
import { AccountDataModule } from '../../src/account-data/index.js'
import { ACCOUNT_DELETIONS, AccountDeletions } from '../../src/account-data/application/account-deletions.js'
import { ACCOUNT_ERASURE, AccountErasure } from '../../src/account-data/application/account-erasure.js'
import { DATA_EXPORTS, DataExports } from '../../src/account-data/application/data-exports.js'
import { Global, Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { NestApplicationContextOptions } from '@nestjs/common/interfaces/nest-application-context-options.interface.js'
import { type BotConfiguration, googleNewsSourceOf, runsQueue } from '@quaerentor/contracts'
import type { ReaderFeed } from '@quaerentor/kernel'
import type { StoredBot } from '../../src/bots/application/stored-bot.js'
import {
  createFileStorage,
  createIdentity,
  DEFAULT_SIGN_UP_LIMITS,
  FILE_STORAGE,
  IDENTITY,
  LEGAL_OPERATOR,
  SIGN_UP_LIMIT_SETTINGS,
  SUPPORT_ADDRESS
} from '../../src/accounts/index.js'
import { SESSIONS, Sessions } from '../../src/accounts/application/sessions.js'
import { NO_FILES } from '../support/accounts/no-files.js'
import { NO_IDENTITY } from '../support/accounts/no-identity.js'
import {
  BOT_SECRETS,
  BotSecrets,
  BotsRunnerModule,
  BOTS,
  Bots,
  BotsModule,
  DESTINATION_TOKENS,
  DestinationTokens
} from '../../src/bots/index.js'
import { withOwnerDefaults } from '../../src/bots/domain/bot-version.js'
import { BotsController, seenBy } from '../../src/bots/interfaces/bots.controller.js'
import { createDatabase } from '../../src/database/index.js'
import {
  API_KEY_CHECK,
  CLOCK,
  DATABASE,
  GEMINI_SETTINGS,
  JOB_QUEUE,
  LOGGER,
  RUN_SETTINGS,
  RUNNER_GROUP,
  STAGE_CONCURRENCY,
  SECRET_CIPHER,
  SECRET_ENCRYPTER,
  SERVICE_BOT_SETTINGS,
  TAVILY_API_URL,
  TELEGRAM_API_URL
} from '../../src/nest/index.js'
import { TOPIC_GATE } from '../../src/runs/index.js'
import { OPEN_TOPIC_GATE } from '../support/open-topic-gate.js'
import { createLogger } from '../../src/logging/index.js'
import { DATA_REQUESTS, DataRequests, SearchModule } from '../../src/search/index.js'
import { REQUESTS_OVER } from '../../src/search/data-request-tests.module.js'
import type { GuardedFetcher } from '../../src/search/application/guarded-fetcher.js'
import { TopicGateModule } from '../../src/test-mode/index.js'
import { SNAPSHOT_FOLLOWER } from '../../src/bot-versions/index.js'
import { AutomaticUpdate } from '../../src/bots-library/application/automatic-update.js'
import { BotsLibraryRunnerModule } from '../../src/bots-library/index.js'
import { LIBRARY, Library, LibraryModule, LibraryRunnerModule } from '../../src/library/index.js'
import { PUBLICATIONS, Publications, PublishingModule, PublishingRunnerModule } from '../../src/publishing/index.js'
import { WRITINGS, Writings, WritingModule } from '../../src/writing/index.js'
import { API_KEYS, ApiKeys, USER_KEYS, UserKeys, UserKeysModule } from '../../src/accounts/index.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { MemoryBots } from '../support/memory-bots.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { NotificationsRunnerModule } from '../../src/notifications/index.js'
import { RUNS, Runs, RunsModule, RunsRunnerModule } from '../../src/runs/index.js'
import { MemoryTokens } from '../support/memory-tokens.js'
import { LARGE_LIMITS, largeLimits } from '../support/plans/no-limits.js'
import { NO_BOT_DRAFTS } from '../support/no-bot-drafts.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  language: 'en',
  timeZone: 'Europe/London',
  access: 'active' as const,
  googleOff: false,
  onboardingDone: false,
  tourDone: false,
  eraseAt: null,
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-12T10:00:00Z')

/** Accepts every token, as Telegram would a good one. */
const acceptAll = { refusalOf: () => Promise.resolve(null) }

const withoutDefaults = Object.fromEntries(
  Object.entries(ownerConfiguration).filter(([key]) => key !== 'language' && key !== 'timeZone')
) as Omit<BotConfiguration, 'language' | 'timeZone'>

function botsOf(repository = new MemoryBots(), newId: () => string = () => BOT_ID, limits = largeLimits()): Bots {
  return new Bots(repository, new BotSchedules(new InMemoryJobQueue()), { now: () => at }, newId, limits)
}

/** The ids of the bots of a test, one after another. */
const idsFrom = (): (() => string) => {
  let count = 0
  return () => `00000000-0000-4000-8000-0000000000c${String((count += 1))}`
}

const BOB = { ...ANN, id: '00000000-0000-4000-8000-00000000000b' }
// The owner's configuration runs at 07:00 and 16:00 Kyiv time, which is 05:00 and 14:00 UTC in December
const NEXT_RUN = new Date('2026-12-12T14:00:00Z')

describe('the retention in force (I-113)', () => {
  it("is each bot's newest period, at most what its user's plan allows, a deleted bot's too", async () => {
    let next = 0
    let allowed = 60
    const bots = new Bots(
      new MemoryBots(),
      new BotSchedules(new InMemoryJobQueue()),
      { now: () => new Date(0) },
      () => `00000000-0000-4000-8000-0000000000b${String(++next)}`,
      { limitsOf: () => Promise.resolve({ ...LARGE_LIMITS, retentionDays: allowed }) }
    )
    const make = (days: number, enabled = true): ReturnType<Bots['create']> =>
      bots.create(ANN, { name: 'News', configuration: { ...ownerConfiguration, retention: { enabled, days } } })
    await make(3)
    await make(30)
    await make(3, false)
    await bots.delete(ANN, '00000000-0000-4000-8000-0000000000b1')

    // A smaller plan reaches the posts already sent
    allowed = 14

    expect(await bots.retentions()).toEqual([
      { botId: '00000000-0000-4000-8000-0000000000b1', days: 3 },
      { botId: '00000000-0000-4000-8000-0000000000b2', days: 14 }
    ])
  })
})

describe('the bots', () => {
  it("give a new bot its user's language and time zone where its configuration names none", async () => {
    const created = await botsOf().create(ANN, { name: 'News', configuration: withoutDefaults })
    if (!created.ok) throw new Error('The bot was refused')
    const bot = created.value

    expect(bot).toMatchObject({ id: BOT_ID, userId: ANN.id, state: 'active', version: 1, createdAt: at, updatedAt: at })
    expect(bot.configuration).toMatchObject({ language: 'en', timeZone: 'Europe/London' })
    expect(withOwnerDefaults({ language: 'uk', timeZone: 'Europe/Kyiv' }, ANN)).toEqual({
      language: 'uk',
      timeZone: 'Europe/Kyiv'
    })
  })

  it('find, save and delete only a bot of the user, by an id that is a UUID', async () => {
    const bots = botsOf()
    await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
    const bob = { ...ANN, id: '00000000-0000-4000-8000-00000000000b' }
    const save = { name: 'Renamed', version: 1, configuration: ownerConfiguration }

    expect(await bots.read(bob, BOT_ID)).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.read(ANN, 'not-a-uuid')).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.update(ANN, 'not-a-uuid', save)).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.delete(ANN, 'not-a-uuid')).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.update(ANN, BOT_ID, save)).toMatchObject({ ok: true, value: { version: 2, name: 'Renamed' } })
    expect(await bots.update(ANN, BOT_ID, save)).toEqual({ ok: false, error: 'stale-version' })
    expect(
      await bots.update(ANN, BOT_ID, { version: 2, configuration: { ...ownerConfiguration, itemLimit: 11 } })
    ).toMatchObject({
      ok: true,
      value: { version: 3, name: 'Renamed' }
    })
    expect(await bots.delete(bob, BOT_ID)).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.delete(ANN, BOT_ID)).toEqual({ ok: true, value: true })
    expect(await bots.list(ANN)).toEqual([])
  })

  it('save each source of search with the room for the queries of the bot, whoever sends the settings (a new bot, a save, a copy) (I-256)', async () => {
    const bots = botsOf()
    const queries = ownerConfiguration.include.reduce((sum, { queries: own }) => sum + own.length, 0)
    const small = (id: string, searchesPerRun: number): BotConfiguration['sources']['sources'][number] =>
      ({ ...googleNewsSourceOf('uk'), id, searchesPerRun }) as BotConfiguration['sources']['sources'][number]
    const sendsSmall = (...budgets: number[]): BotConfiguration => ({
      ...ownerConfiguration,
      sources: {
        ...ownerConfiguration.sources,
        sources: budgets.map((budget, index) => small(`google-${String(index)}`, budget))
      }
    })
    const budgetsOf = (bot: StoredBot | undefined): number[] =>
      (bot?.configuration.sources.sources ?? []).flatMap((source) =>
        'searchesPerRun' in source ? [source.searchesPerRun] : []
      )

    expect(queries).toBeGreaterThan(1)
    const created = await bots.create(ANN, { name: 'News', configuration: sendsSmall(1, queries + 5) })
    expect(budgetsOf(created.ok ? created.value : undefined)).toEqual([queries, queries + 5])
    const saved = await bots.update(ANN, BOT_ID, { version: 1, configuration: sendsSmall(1) })
    expect(budgetsOf(saved.ok ? saved.value : undefined)).toEqual([queries])
    const copied = await bots.duplicate(ANN, BOT_ID, 'Copy')
    expect(budgetsOf(copied.ok ? copied.value : undefined)).toEqual([queries])
  })
})

/** The owner's configuration with the sources of a bot saved before feeds had to be HTTPS. */
const withFeeds = (...addresses: string[]): BotConfiguration => ({
  ...ownerConfiguration,
  topics: ownerConfiguration.topics.map((topic) => ({ ...topic, fixedItems: [] })),
  sources: {
    ...ownerConfiguration.sources,
    sources: [
      {
        id: 'rss',
        kind: 'rss',
        enabled: true,
        maxCandidates: 10,
        feeds: addresses.map((url, index) => ({ domain: `feed${String(index)}.example`, url }))
      }
    ]
  }
})

const OLD = 'http://old.example/rss'

describe('a feed address over HTTP', () => {
  it('is refused for a new bot and when a save adds it, and kept where it was saved before (I-49)', async () => {
    const repository = new MemoryBots()
    const bots = botsOf(repository, idsFrom())
    const insecure = { ok: false, error: 'insecure-feed' }

    expect(await bots.create(ANN, { name: 'News', configuration: withFeeds(OLD) })).toEqual(insecure)
    // A bot saved before the rule, as the store holds it
    await repository.create(
      {
        id: BOT_ID,
        userId: ANN.id,
        name: 'Old',
        state: 'active',
        runnerGroup: 'default',
        version: 1,
        configuration: withFeeds(OLD),
        tokens: [],
        createdAt: at,
        updatedAt: at
      },
      10
    )

    expect((await bots.read(ANN, BOT_ID)).ok).toBe(true)
    expect(
      await bots.update(ANN, BOT_ID, {
        version: 1,
        configuration: withFeeds(OLD, 'HTTP://new.example/rss')
      })
    ).toEqual(insecure)
    expect(
      await bots.update(ANN, BOT_ID, { version: 1, configuration: withFeeds(OLD, 'https://new.example/rss') })
    ).toMatchObject({ ok: true, value: { version: 2 } })
    expect(await bots.duplicate(ANN, BOT_ID, 'Copy')).toMatchObject({ ok: true })
    await expect(
      new BotsController(
        bots,
        new DestinationTokens(bots, new MemoryTokens(), null, acceptAll, { now: () => at }),
        new RequestSecrets(bots, new MemoryRequestSecrets(), null, { now: () => new Date(0) }, NO_BOT_DRAFTS),
        NO_COPIES,
        NO_IMAGES,
        NO_MANAGER_NOTICES,
        NO_GIFTS
      ).create(ANN, { name: 'News', configuration: withFeeds(OLD) })
    ).rejects.toMatchObject({ status: 422, response: { code: 'feed_not_https' } })
  })
})

describe('the bots renamed, copied and listed with their next run', () => {
  it('rename a bot of the user only, as a version of its own with the configuration it had', async () => {
    const bots = botsOf()
    await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })

    expect(await bots.rename(BOB, BOT_ID, 'Mine')).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.rename(ANN, 'not-a-uuid', 'Mine')).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.rename(ANN, BOT_ID, 'Daily')).toMatchObject({
      ok: true,
      value: { name: 'Daily', version: 2, configuration: ownerConfiguration }
    })
  })

  it("copy a bot with its configuration under the given name, refuse a copy past the plan's bots, and tell no other user's bot", async () => {
    const repository = new MemoryBots()
    const bots = botsOf(repository, idsFrom(), largeLimits({ bots: 2 }))
    const source = await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
    if (!source.ok) throw new Error('The bot was refused')

    const copy = await bots.duplicate(ANN, source.value.id, 'News (copy)')
    expect(copy).toMatchObject({
      ok: true,
      value: { name: 'News (copy)', state: 'active', version: 1, tokens: [], configuration: ownerConfiguration }
    })
    expect(copy.ok && copy.value.id).not.toBe(source.value.id)
    expect(await bots.duplicate(ANN, source.value.id, 'Third')).toEqual({ ok: false, error: { limit: 'bots' } })
    expect(await bots.duplicate(BOB, source.value.id, 'Mine')).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.duplicate(ANN, 'not-a-uuid', 'Mine')).toEqual({ ok: false, error: 'not-found' })
  })

  it('give each active bot the time of its next scheduled run, and a paused bot none', async () => {
    const bots = botsOf()
    const created = await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
    if (!created.ok) throw new Error('The bot was refused')

    expect(await bots.nextRunOf(created.value)).toEqual(NEXT_RUN)
    expect(await bots.list(ANN)).toMatchObject([{ id: BOT_ID, nextRunAt: NEXT_RUN }])
    const paused = await bots.pause(ANN, BOT_ID)
    if (!paused.ok) throw new Error('The bot was not found')
    expect(await bots.nextRunOf(paused.value)).toBeNull()
    expect(await bots.list(ANN)).toMatchObject([{ id: BOT_ID, state: 'paused', nextRunAt: null }])
  })

  it('give a bot with no live channel no next run, as none of its runs starts (task 21.14)', async () => {
    const bots = botsOf()
    const destinations = ownerConfiguration.destinations.map((destination) => ({
      ...destination,
      mode: 'test' as const
    }))
    const created = await bots.create(ANN, { name: 'News', configuration: { ...ownerConfiguration, destinations } })
    if (!created.ok) throw new Error('The bot was refused')

    expect(await bots.nextRunOf(created.value)).toBeNull()
    expect(await bots.list(ANN)).toMatchObject([{ id: BOT_ID, state: 'active', nextRunAt: null }])
  })

  it('show the next run of a bot whose own chat is off while its readers get the posts, by the rule that starts a run (task 27.4)', async () => {
    const [channel] = ownerConfiguration.destinations
    if (channel === undefined) throw new Error('The owner configuration has a channel')
    const digestOff = {
      ...channel,
      id: 'digest',
      network: 'telegram-digest' as const,
      channel: 'digest',
      mode: 'off' as const
    }
    const only = { ...ownerConfiguration, destinations: [digestOff] }
    // The feed answers for a bot by its owner: the rule of the permission and the readers is the feed's, asked as a run asks it
    const asked: string[] = []
    const feed = (readers: string[]): ReaderFeed => ({
      audienceOf: (botId, ownerId) => {
        asked.push(`${botId} ${ownerId}`)
        return Promise.resolve({ readers })
      }
    })
    const make = async (readers: ReaderFeed, configuration: BotConfiguration = only): Promise<[Bots, StoredBot]> => {
      const bots = new Bots(
        new MemoryBots(),
        new BotSchedules(new InMemoryJobQueue()),
        { now: () => at },
        () => BOT_ID,
        largeLimits(),
        undefined,
        readers
      )
      const created = await bots.create(ANN, { name: 'News', configuration })
      if (!created.ok) throw new Error('The bot was refused')
      return [bots, created.value]
    }

    const [withReaders, readersBot] = await make(feed(['7000000001']))
    expect(await withReaders.nextRunOf(readersBot)).toEqual(NEXT_RUN)
    // A guest is shown none, so that a next run that came and went with the readers would not tell them there are some
    expect(await withReaders.nextRunOf(readersBot, false)).toBeNull()
    expect(await withReaders.list(ANN)).toMatchObject([{ id: BOT_ID, nextRunAt: NEXT_RUN }])
    expect(asked).toContain(`${BOT_ID} ${ANN.id}`)
    // No reader to write to, or the rule says no: the audience is empty and the bot does not run
    const [alone, aloneBot] = await make(feed([]))
    expect(await alone.nextRunOf(aloneBot)).toBeNull()
    expect(await alone.list(ANN)).toMatchObject([{ id: BOT_ID, nextRunAt: null }])
    // A digest in test mode feeds no reader, and a bot with a live channel runs as it did; neither asks the feed
    asked.length = 0
    const testing = { ...only, destinations: [{ ...digestOff, mode: 'test' as const }] }
    const [tested, testedBot] = await make(feed(['7000000001']), testing)
    expect(await tested.nextRunOf(testedBot)).toBeNull()
    const [live, liveBot] = await make(feed([]), ownerConfiguration)
    expect(await live.nextRunOf(liveBot)).toEqual(NEXT_RUN)
    expect(asked).toEqual([])
  })

  it('list a bot whose settings this version cannot read with no next run, marked, beside the others (I-179)', async () => {
    const repository = new MemoryBots()
    const summary = { name: 'Old', state: 'active' as const, version: 1, updatedAt: at }
    repository.list = () =>
      Promise.resolve([
        { ...summary, id: 'b-unreadable', unreadable: true },
        { ...summary, id: BOT_ID, times: ['07:00', '16:00'], timeZone: 'Europe/Kyiv', live: true }
      ])

    expect(await botsOf(repository).list(ANN)).toEqual([
      { ...summary, id: 'b-unreadable', unreadable: true, nextRunAt: null },
      { ...summary, id: BOT_ID, nextRunAt: NEXT_RUN }
    ])
  })
})

describe('the bots moved to another runner group (task 13.12)', () => {
  it("move a bot of any user, and its schedule with it: out of the old group's queue and into the new one's", async () => {
    const queue = new InMemoryJobQueue()
    const bots = new Bots(new MemoryBots(), new BotSchedules(queue), { now: () => at }, () => BOT_ID, largeLimits())
    await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
    expect((await queue.scheduleIds(runsQueue('default'))).length).toBeGreaterThan(0)

    const moved = await bots.moveToGroup(BOT_ID, 'web')

    expect(moved).toMatchObject({ ok: true, value: { before: 'default', bot: { id: BOT_ID, runnerGroup: 'web' } } })
    expect(await queue.scheduleIds(runsQueue('default'))).toEqual([])
    expect((await queue.scheduleIds(runsQueue('web'))).length).toBeGreaterThan(0)
    // The same group again changes nothing
    expect(await bots.moveToGroup(BOT_ID, 'web')).toMatchObject({ ok: true, value: { before: 'web' } })
    expect((await queue.scheduleIds(runsQueue('web'))).length).toBeGreaterThan(0)
  })

  it('leave a paused bot with no schedule in the new group, and tell a bot that is not there or not an id', async () => {
    const queue = new InMemoryJobQueue()
    const bots = new Bots(new MemoryBots(), new BotSchedules(queue), { now: () => at }, () => BOT_ID, largeLimits())
    await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
    await bots.pause(ANN, BOT_ID)

    expect(await bots.moveToGroup(BOT_ID, 'web')).toMatchObject({ ok: true, value: { bot: { state: 'paused' } } })
    expect(await queue.scheduleIds(runsQueue('web'))).toEqual([])
    expect(await bots.moveToGroup('00000000-0000-4000-8000-0000000000ff', 'web')).toEqual({
      ok: false,
      error: 'not-found'
    })
    expect(await bots.moveToGroup('not-a-uuid', 'web')).toEqual({ ok: false, error: 'not-found' })
  })
})

describe('the controller of the bots', () => {
  it('answers by the contract, and turns a failure into its HTTP error', async () => {
    const bots = botsOf()
    const discarded: string[] = []
    const controller = new BotsController(
      bots,
      new DestinationTokens(bots, new MemoryTokens(), null, acceptAll, { now: () => at }),
      new RequestSecrets(bots, new MemoryRequestSecrets(), null, { now: () => new Date(0) }, NO_BOT_DRAFTS),
      NO_COPIES,
      { discardOf: (botId) => Promise.resolve(void discarded.push(botId)) },
      NO_MANAGER_NOTICES,
      NO_GIFTS
    )
    const created = await controller.create(ANN, { name: 'News', configuration: ownerConfiguration })
    const save = { name: 'Renamed', version: 1, configuration: ownerConfiguration }

    expect(created).toMatchObject({
      id: BOT_ID,
      createdAt: at.toISOString(),
      updatedAt: at.toISOString(),
      nextRunAt: NEXT_RUN.toISOString()
    })
    expect(created).not.toHaveProperty('userId')
    expect(created.tokens).toEqual([])
    expect(await controller.list(ANN)).toEqual({
      bots: [
        {
          id: BOT_ID,
          name: 'News',
          state: 'active',
          version: 1,
          updatedAt: at.toISOString(),
          nextRunAt: NEXT_RUN.toISOString()
        }
      ]
    })
    expect(await controller.read(ANN, BOT_ID)).toEqual(created)
    expect(await controller.update(ANN, BOT_ID, save)).toMatchObject({ version: 2 })
    await expect(controller.update(ANN, BOT_ID, save)).rejects.toMatchObject({ status: 409 })
    expect(await controller.rename(ANN, BOT_ID, { name: 'Daily' })).toMatchObject({ name: 'Daily', version: 3 })
    await expect(controller.rename(ANN, 'x', { name: 'Daily' })).rejects.toMatchObject({ status: 404 })
    expect(await controller.duplicate(ANN, BOT_ID, { name: 'Copy' })).toMatchObject({ name: 'Copy', version: 1 })
    await expect(controller.duplicate(ANN, 'x', { name: 'Copy' })).rejects.toMatchObject({ status: 404 })
    expect(await controller.pause(ANN, BOT_ID)).not.toHaveProperty('nextRunAt')
    await expect(controller.read(ANN, 'x')).rejects.toMatchObject({ status: 404 })
    expect(await controller.delete(ANN, BOT_ID)).toEqual({ deleted: true })
    await expect(controller.delete(ANN, BOT_ID)).rejects.toMatchObject({ status: 404 })
    // The pictures of its public profile are deleted with it, and only with the one deletion that happened
    expect(discarded).toEqual([BOT_ID])
  })
})

describe('the controller of the bots, for a manager of a bot (task I-233)', () => {
  const MAX = { id: ANN.id, language: ANN.language, timeZone: ANN.timeZone, by: 'max', botAccess: 'manager' } as const
  const [destination] = ownerConfiguration.destinations
  if (destination === undefined) throw new Error('The owner configuration has a channel')

  const controllerOf = (): {
    controller: BotsController
    told: string[]
    gifts: string[]
    secrets: MemoryRequestSecrets
  } => {
    const bots = botsOf()
    const told: string[] = []
    const gifts: string[] = []
    const secrets = new MemoryRequestSecrets()
    const controller = new BotsController(
      bots,
      new DestinationTokens(bots, new MemoryTokens(), new FakeCipher(), acceptAll, { now: () => at }),
      new RequestSecrets(bots, secrets, new FakeCipher(), { now: () => new Date(0) }, NO_BOT_DRAFTS),
      NO_COPIES,
      { discardOf: () => Promise.resolve() },
      {
        told: (by, _botId, acts) => Promise.resolve(void told.push(`${by}:${acts.join('+')}`)),
        holds: () => Promise.resolve(true)
      },
      {
        given: (_botId, kind, ref, by) => Promise.resolve(void gifts.push(`${kind}/${ref}/${by ?? 'owner'}`)),
        taken: (_botId, kind, ref) => Promise.resolve(void gifts.push(`taken ${kind}/${ref}`))
      }
    )
    return { controller, told, gifts, secrets }
  }

  it('keeps the tokens of a manager’s channel, tells the owner of what they gave, and shows them the hint the owner sees', async () => {
    const { controller, told, gifts } = controllerOf()
    await controller.create(ANN, { name: 'News', configuration: { ...ownerConfiguration, destinations: [] } })

    const added = await controller.addDestination(MAX, BOT_ID, {
      version: 1,
      token: '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw',
      destination: { ...destination, id: 'second', channel: '@second_channel' }
    })
    const replaced = await controller.setToken(MAX, BOT_ID, 'second', {
      token: '987654321:BBHdqTcvCH1vGWJxfSeofSAs0K5PALDzzz'
    })
    await controller.deleteToken(MAX, BOT_ID, 'second')

    expect(added.tokens[0]?.hint).toMatch(/…/u)
    expect(replaced.hint).toMatch(/…/u)
    expect(gifts).toEqual(['channel_token/second/max', 'channel_token/second/max', 'taken channel_token/second'])
    expect(told).toEqual(['max:channel_added+token_given', 'max:token_given', 'max:token_removed'])
  })

  it('tells the owner what a manager’s save did to the channels: added, moved to another address, taken away, and nothing for none', async () => {
    const { controller, told } = controllerOf()
    const created = await controller.create(ANN, { name: 'News', configuration: ownerConfiguration })
    let version = created.version
    const save = async (destinations: (typeof ownerConfiguration)['destinations']): Promise<void> => {
      const saved = await controller.update(MAX, BOT_ID, {
        version,
        configuration: { ...ownerConfiguration, destinations }
      })
      version = saved.version
    }

    await save([destination])
    await save([destination, { ...destination, id: 'second', channel: '@second_channel' }])
    await save([destination, { ...destination, id: 'second', channel: '@elsewhere' }])
    await save([destination])

    // The first save changes no channel: nothing to tell, and the notice of none is no notice
    expect(told).toEqual(['max:', 'max:channel_added', 'max:channel_added+channel_removed', 'max:channel_removed'])
  })

  it('keeps a manager’s secret by its name, tells the owner, and refuses to take away a name that a request still uses', async () => {
    const { controller, told, gifts, secrets } = controllerOf()
    await controller.create(ANN, { name: 'News', configuration: ownerConfiguration })

    const saved = await controller.setRequestSecret(MAX, BOT_ID, 'SPARE', {
      value: 'a-value-of-the-managers',
      origins: []
    })
    const listed = await controller.listRequestSecrets(MAX, BOT_ID)
    await controller.deleteRequestSecret(MAX, BOT_ID, 'SPARE')

    expect(saved.hint).toMatch(/…/u)
    expect(listed.secrets[0]?.hint).toMatch(/…/u)
    expect(secrets.secrets.size).toBe(0)
    expect(gifts).toEqual(['request_secret/SPARE/max', 'taken request_secret/SPARE'])
    expect(told).toEqual(['max:secret_given', 'max:secret_removed'])
  })

  it('tells nobody what the owner does', async () => {
    const { controller, told, gifts } = controllerOf()
    await controller.create(ANN, { name: 'News', configuration: ownerConfiguration })

    await controller.setRequestSecret(ANN, BOT_ID, 'SPARE', { value: 'a-value-of-the-owners', origins: [] })

    expect(told).toEqual([])
    expect(gifts).toEqual(['request_secret/SPARE/owner'])
  })
})

describe('the controller of the bots, for a guest of a bot (task 22.1)', () => {
  const EDDIE = {
    id: ANN.id,
    language: ANN.language,
    timeZone: ANN.timeZone,
    by: 'eddie',
    botAccess: 'editor'
  } as const
  const VERA = { ...EDDIE, by: 'vera', botAccess: 'viewer' } as const
  const [destination] = ownerConfiguration.destinations

  const controllerOf = (
    withoutPrivate: string[] = []
  ): { controller: BotsController; bots: ReturnType<typeof botsOf> } => {
    const bots = botsOf()
    const controller = new BotsController(
      bots,
      new DestinationTokens(bots, new MemoryTokens(), new FakeCipher(), acceptAll, { now: () => at }),
      new RequestSecrets(bots, new MemoryRequestSecrets(), null, { now: () => new Date(0) }, NO_BOT_DRAFTS),
      {
        copy: () => Promise.resolve(),
        withoutPrivate: (botId, configuration) => {
          withoutPrivate.push(botId)
          return Promise.resolve(configuration)
        }
      },
      { discardOf: () => Promise.resolve() },
      NO_MANAGER_NOTICES,
      NO_GIFTS
    )
    return { controller, bots }
  }

  it('lets an editor change a template and no channel, and tells them so where they asked for more', async () => {
    const { controller } = controllerOf()
    await controller.create(ANN, { name: 'News', configuration: ownerConfiguration })
    if (destination === undefined) throw new Error('The owner configuration has a channel')
    const header = { ...destination.template.header, text: 'By Eddie' }
    const retemplated = { ...destination, template: { ...destination.template, header } }

    const saved = await controller.update(EDDIE, BOT_ID, {
      version: 1,
      configuration: { ...ownerConfiguration, destinations: [retemplated] }
    })
    await expect(
      controller.update(EDDIE, BOT_ID, {
        version: 2,
        configuration: { ...ownerConfiguration, destinations: [{ ...retemplated, channel: '@elsewhere' }] }
      })
    ).rejects.toMatchObject({ status: 403, response: { code: 'bot_channels_owner_only' } })
    await expect(
      controller.addDestination(EDDIE, BOT_ID, {
        version: 2,
        token: '123456:abcdefghijklmnopqrstuvwxyz',
        destination: { ...retemplated, id: 'second', channel: '@second' }
      })
    ).rejects.toMatchObject({ status: 403, response: { code: 'bot_channels_owner_only' } })

    expect(saved.version).toBe(2)
    expect(saved.configuration.destinations[0]?.template.header.text).toBe('By Eddie')
  })

  it('shows a guest the tokens that are set and not a character of them', async () => {
    const { controller } = controllerOf()
    const created = await controller.create(ANN, { name: 'News', configuration: ownerConfiguration })
    const withToken = { ...created, tokens: [{ destinationId: 'main', hint: 'wxyz', updatedAt: at.toISOString() }] }

    expect(seenBy(withToken, {}).tokens).toEqual(withToken.tokens)
    expect(seenBy(withToken, VERA).tokens).toEqual([{ ...withToken.tokens[0], hint: '' }])
    expect(seenBy(withToken).tokens).toEqual(withToken.tokens)
    expect((await controller.read(VERA, BOT_ID)).tokens).toEqual([])
    expect((await controller.pause(VERA, BOT_ID)).state).toBe('paused')
  })

  it("copies a bot to the guest's own account, without what the owner keeps private, and an owner's own copy with it", async () => {
    const withoutPrivate: string[] = []
    const { controller, bots } = controllerOf(withoutPrivate)
    await controller.create(ANN, { name: 'News', configuration: ownerConfiguration })
    const guest = { ...ANN, id: 'vera-account' }

    const own = await controller.duplicate(ANN, BOT_ID, { name: 'Own' })
    const copy = await controller.duplicate(VERA, BOT_ID, { name: 'Guest copy' }, guest)

    expect(withoutPrivate).toEqual([BOT_ID])
    expect(own.name).toBe('Own')
    expect(copy.name).toBe('Guest copy')
    expect(await bots.read({ id: 'vera-account' }, copy.id)).toMatchObject({ ok: true })
  })
})

describe('the Nest modules of the bots and the accounts', () => {
  it("make their facades from the services of the process, the API's and the runner's", async () => {
    @Global()
    @Module({
      providers: [
        { provide: DATABASE, useValue: createDatabase('postgresql://nobody@localhost:9/none') },
        { provide: CLOCK, useValue: { now: () => at } },
        { provide: IDENTITY, useValue: createIdentity(NO_IDENTITY) },
        { provide: LEGAL_OPERATOR, useValue: null },
        { provide: SUPPORT_ADDRESS, useValue: null },
        { provide: SIGN_UP_LIMIT_SETTINGS, useValue: DEFAULT_SIGN_UP_LIMITS },
        { provide: FILE_STORAGE, useValue: createFileStorage(NO_FILES) },
        // The deletion of an account cancels its subscriptions (task 17.3): the billing with no gateway
        { provide: PAYMENT_GATEWAY, useValue: new NoPaymentGateway() },
        { provide: TEST_PAYMENT_GATEWAY, useValue: new NoPaymentGateway() },
        {
          provide: BILLING_SETTINGS,
          useValue: { returnUrl: 'http://localhost/plans', testReturnUrl: 'http://localhost/admin/test-payments' }
        },
        { provide: SECRET_ENCRYPTER, useValue: new FakeCipher() },
        { provide: SECRET_CIPHER, useValue: new FakeCipher() },
        { provide: TELEGRAM_API_URL, useValue: 'http://localhost:9' },
        { provide: TOPIC_GATE, useValue: OPEN_TOPIC_GATE },
        {
          provide: SERVICE_BOT_SETTINGS,
          useValue: { apiUrl: 'http://localhost:9', token: '', polls: false, siteUrl: '' }
        },
        { provide: API_KEY_CHECK, useValue: keysAre() },
        { provide: JOB_QUEUE, useValue: new InMemoryJobQueue() },
        { provide: RUN_SETTINGS, useValue: { pauseAfterFailures: 3 } },
        { provide: RUNNER_GROUP, useValue: 'default' },
        { provide: STAGE_CONCURRENCY, useValue: ONE_JOB_A_STAGE },
        { provide: LOGGER, useValue: createLogger({ service: 'test', level: 'silent' }) },
        { provide: TAVILY_API_URL, useValue: 'http://localhost:9' },
        { provide: GEMINI_SETTINGS, useValue: { apiUrl: 'http://localhost:9', model: 'm', fallbackModel: 'f' } }
      ],
      exports: [
        DATABASE,
        CLOCK,
        IDENTITY,
        LEGAL_OPERATOR,
        SUPPORT_ADDRESS,
        SIGN_UP_LIMIT_SETTINGS,
        FILE_STORAGE,
        SECRET_ENCRYPTER,
        SECRET_CIPHER,
        TELEGRAM_API_URL,
        SERVICE_BOT_SETTINGS,
        TOPIC_GATE,
        API_KEY_CHECK,
        JOB_QUEUE,
        RUN_SETTINGS,
        RUNNER_GROUP,
        STAGE_CONCURRENCY,
        LOGGER,
        TAVILY_API_URL,
        GEMINI_SETTINGS,
        PAYMENT_GATEWAY,
        TEST_PAYMENT_GATEWAY,
        BILLING_SETTINGS
      ]
    })
    class Services {}
    @Module({
      imports: [
        Services,
        AccountDataModule,
        BotsModule,
        BotsRunnerModule,
        NotificationsRunnerModule,
        UserKeysModule,
        RunsModule,
        RunsRunnerModule,
        TopicGateModule,
        SearchModule,
        WritingModule,
        PublishingModule,
        PublishingRunnerModule,
        LibraryModule,
        LibraryRunnerModule,
        BotsLibraryRunnerModule
      ]
    })
    class Root {}
    const quiet: Pick<NestApplicationContextOptions, 'logger' | 'abortOnError'> = { logger: false, abortOnError: false }

    const context = await NestFactory.createApplicationContext(Root, quiet)

    expect(context.get(ACCOUNT_DELETIONS, { strict: false })).toBeInstanceOf(AccountDeletions)
    expect(context.get(ACCOUNT_ERASURE, { strict: false })).toBeInstanceOf(AccountErasure)
    expect(context.get(DATA_EXPORTS, { strict: false })).toBeInstanceOf(DataExports)
    expect(context.get(BOTS)).toBeInstanceOf(Bots)
    expect(context.get(SESSIONS, { strict: false })).toBeInstanceOf(Sessions)
    expect(context.get(DESTINATION_TOKENS, { strict: false })).toBeInstanceOf(DestinationTokens)
    expect(context.get(API_KEYS, { strict: false })).toBeInstanceOf(ApiKeys)
    expect(context.get(BOT_SECRETS)).toBeInstanceOf(BotSecrets)
    expect(context.get(USER_KEYS)).toBeInstanceOf(UserKeys)
    expect(context.get(RUNS, { strict: false })).toBeInstanceOf(Runs)
    expect(context.get(WRITINGS, { strict: false })).toBeInstanceOf(Writings)
    expect(context.get(PUBLICATIONS, { strict: false })).toBeInstanceOf(Publications)
    expect(context.get(LIBRARY, { strict: false })).toBeInstanceOf(Library)
    expect(context.get(SNAPSHOT_FOLLOWER, { strict: false })).toBeInstanceOf(AutomaticUpdate)
    // The guarded request over the steps of a fetching server is the same one, with the steps given
    const steps: GuardedFetcher = { send: () => Promise.reject(new Error('no step here')) }
    const over = context.get<(steps: GuardedFetcher) => unknown>(REQUESTS_OVER, { strict: false })(steps)
    expect(over).toBeInstanceOf(DataRequests)
    expect(over).not.toBe(context.get(DATA_REQUESTS, { strict: false }))
    await context.close()
  })
})
