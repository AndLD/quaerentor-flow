import 'reflect-metadata'
import { Global, Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { NestApplicationContextOptions } from '@nestjs/common/interfaces/nest-application-context-options.interface.js'
import type { BotConfiguration } from '@quaerentor/contracts'
import { createFileStorage, createIdentity, FILE_STORAGE, IDENTITY } from '../../src/accounts/index.js'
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
import { BotsController } from '../../src/bots/interfaces/bots.controller.js'
import { createDatabase } from '../../src/database/index.js'
import {
  CLOCK,
  DATABASE,
  GEMINI_SETTINGS,
  JOB_QUEUE,
  LOGGER,
  RUN_SETTINGS,
  RUNNER_GROUP,
  SECRET_CIPHER,
  SECRET_ENCRYPTER,
  TAVILY_API_URL,
  TELEGRAM_API_URL
} from '../../src/nest/index.js'
import { createLogger } from '../../src/logging/index.js'
import { SearchModule } from '../../src/search/index.js'
import { LIBRARY, Library, LibraryModule, LibraryRunnerModule } from '../../src/library/index.js'
import { PUBLICATIONS, Publications, PublishingModule, PublishingRunnerModule } from '../../src/publishing/index.js'
import { WRITINGS, Writings, WritingModule } from '../../src/writing/index.js'
import { API_KEYS, ApiKeys, USER_KEYS, UserKeys, UserKeysModule } from '../../src/accounts/index.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { MemoryBots } from '../support/memory-bots.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { RUNS, Runs, RunsModule, RunsRunnerModule } from '../../src/runs/index.js'
import { MemoryTokens } from '../support/memory-tokens.js'
import { largeLimits } from '../support/plans/no-limits.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  language: 'en',
  timeZone: 'Europe/London',
  access: 'active' as const,
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-12T10:00:00Z')

/** Accepts every token, as Telegram would a good one. */
const acceptAll = { isAccepted: () => Promise.resolve(true) }

const withoutDefaults = Object.fromEntries(
  Object.entries(ownerConfiguration).filter(([key]) => key !== 'language' && key !== 'timeZone')
) as Omit<BotConfiguration, 'language' | 'timeZone'>

function botsOf(repository = new MemoryBots()): Bots {
  return new Bots(repository, new BotSchedules(new InMemoryJobQueue()), { now: () => at }, () => BOT_ID, largeLimits())
}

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
    expect(await bots.delete(bob, BOT_ID)).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.delete(ANN, BOT_ID)).toEqual({ ok: true, value: true })
    expect(await bots.list(ANN)).toEqual([])
  })
})

describe('the controller of the bots', () => {
  it('answers by the contract, and turns a failure into its HTTP error', async () => {
    const bots = botsOf()
    const controller = new BotsController(
      bots,
      new DestinationTokens(bots, new MemoryTokens(), null, acceptAll, { now: () => at })
    )
    const created = await controller.create(ANN, { name: 'News', configuration: ownerConfiguration })
    const save = { name: 'Renamed', version: 1, configuration: ownerConfiguration }

    expect(created).toMatchObject({ id: BOT_ID, createdAt: at.toISOString(), updatedAt: at.toISOString() })
    expect(created).not.toHaveProperty('userId')
    expect(created.tokens).toEqual([])
    expect(await controller.list(ANN)).toEqual({
      bots: [{ id: BOT_ID, name: 'News', state: 'active', version: 1, updatedAt: at.toISOString() }]
    })
    expect(await controller.read(ANN, BOT_ID)).toEqual(created)
    expect(await controller.update(ANN, BOT_ID, save)).toMatchObject({ version: 2 })
    await expect(controller.update(ANN, BOT_ID, save)).rejects.toMatchObject({ status: 409 })
    await expect(controller.read(ANN, 'x')).rejects.toMatchObject({ status: 404 })
    expect(await controller.delete(ANN, BOT_ID)).toEqual({ deleted: true })
    await expect(controller.delete(ANN, BOT_ID)).rejects.toMatchObject({ status: 404 })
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
        { provide: FILE_STORAGE, useValue: createFileStorage(NO_FILES) },
        { provide: SECRET_ENCRYPTER, useValue: new FakeCipher() },
        { provide: SECRET_CIPHER, useValue: new FakeCipher() },
        { provide: TELEGRAM_API_URL, useValue: 'http://localhost:9' },
        { provide: JOB_QUEUE, useValue: new InMemoryJobQueue() },
        { provide: RUN_SETTINGS, useValue: { pauseAfterFailures: 3 } },
        { provide: RUNNER_GROUP, useValue: 'default' },
        { provide: LOGGER, useValue: createLogger({ service: 'test', level: 'silent' }) },
        { provide: TAVILY_API_URL, useValue: 'http://localhost:9' },
        { provide: GEMINI_SETTINGS, useValue: { apiUrl: 'http://localhost:9', model: 'm', fallbackModel: 'f' } }
      ],
      exports: [
        DATABASE,
        CLOCK,
        IDENTITY,
        FILE_STORAGE,
        SECRET_ENCRYPTER,
        SECRET_CIPHER,
        TELEGRAM_API_URL,
        JOB_QUEUE,
        RUN_SETTINGS,
        RUNNER_GROUP,
        LOGGER,
        TAVILY_API_URL,
        GEMINI_SETTINGS
      ]
    })
    class Services {}
    @Module({
      imports: [
        Services,
        BotsModule,
        BotsRunnerModule,
        UserKeysModule,
        RunsModule,
        RunsRunnerModule,
        SearchModule,
        WritingModule,
        PublishingModule,
        PublishingRunnerModule,
        LibraryModule,
        LibraryRunnerModule
      ]
    })
    class Root {}
    const quiet: Pick<NestApplicationContextOptions, 'logger' | 'abortOnError'> = { logger: false, abortOnError: false }

    const context = await NestFactory.createApplicationContext(Root, quiet)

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
    await context.close()
  })
})
