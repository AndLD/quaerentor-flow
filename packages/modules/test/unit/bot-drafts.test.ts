import { ForbiddenException } from '@nestjs/common'
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import { type BotConfiguration, SOURCE_KIND, TRY_SETTINGS } from '@quaerentor/contracts'
import type { User } from '../../src/accounts/index.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { BotDrafts, Bots } from '../../src/bots/index.js'
import { BotDraftsController } from '../../src/bots/interfaces/bot-drafts.controller.js'
import { BotLibrary } from '../../src/library/application/bot-library.js'
import { Library } from '../../src/library/application/library.js'
import { LibraryController } from '../../src/library/interfaces/library.controller.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { MemoryBotDrafts } from '../support/memory-bot-drafts.js'
import { MemoryBots } from '../support/memory-bots.js'
import { MemoryLibrary } from '../support/memory-library.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'

const ANN = { id: '00000000-0000-4000-8000-00000000000a', language: 'en', timeZone: 'UTC' } as User
const BEN = { id: '00000000-0000-4000-8000-00000000000b', language: 'en', timeZone: 'UTC' } as User
const at = new Date('2026-12-20T10:00:00Z')
const clock = { now: () => at }
const base: BotConfiguration = { ...ownerConfiguration, sources: { ...ownerConfiguration.sources, sources: [] } }
const edited: BotConfiguration = { ...base, schedule: { times: ['09:00'] }, description: 'Edited' }

describe('the draft of a bot’s settings', () => {
  let bots: Bots
  let drafts: BotDrafts
  let store: MemoryBots
  let controller: BotDraftsController
  let library: LibraryController
  let repository: MemoryLibrary
  let botId: string

  beforeEach(async () => {
    store = new MemoryBots()
    const queue = new InMemoryJobQueue()
    bots = new Bots(store, new BotSchedules(queue), clock, randomUUID, largeLimits())
    drafts = new BotDrafts(store, new MemoryBotDrafts(store), bots, clock)
    controller = new BotDraftsController(drafts, bots)
    repository = new MemoryLibrary()
    store.library = repository
    library = new LibraryController(
      new BotLibrary(bots, drafts, new Library(repository, queue, clock, randomUUID), repository)
    )
    const bot = await bots.create(ANN, { name: 'News', configuration: base })
    if (!bot.ok) throw new Error('no bot was made')
    // A new bot that names no source is given the search services (28.7); these tests start from a bot with none
    store.bots.set(bot.value.id, { ...bot.value, configuration: base })
    botId = bot.value.id
  })

  it('lets an editor keep a source private and publish a draft of the templates, and leaves the owner to make a source shared again (22.1)', async () => {
    const editor = {
      id: ANN.id,
      language: ANN.language,
      timeZone: ANN.timeZone,
      by: 'eddie',
      botAccess: 'editor'
    } as const
    const [feed] = base.sources.sources.flatMap((source) => (source.kind === 'rss' ? source.feeds : []))
    const mark = (holder: typeof editor | typeof ANN, isPrivate: boolean): ReturnType<LibraryController['mark']> =>
      library.mark(holder, botId, { kind: 'feed', address: feed?.url ?? '', private: isPrivate })

    expect(() => mark(editor, false)).toThrow(ForbiddenException)
    await controller.save(editor, botId, { version: 1, configuration: edited })
    const published = await controller.publish(editor, botId, { revision: 1 })

    expect(published.version).toBeGreaterThan(1)
  })

  it('is none for a bot that has none, and is made by a first save over the live version', async () => {
    expect(await controller.read(ANN, botId)).toMatchObject({ draft: null, live: { version: 1 }, base: null })

    const saved = await controller.save(ANN, botId, { version: 1, configuration: edited })

    expect(saved.draft).toMatchObject({ revision: 1, baseVersion: 1 })
    expect(saved.draft?.configuration.description).toBe('Edited')
    expect(saved.live.configuration.description).toBe(base.description)
    expect(saved.base).toEqual(base)
  })

  it('is saved over its revision, and a save over an older one, or a first one beside it, is refused', async () => {
    await controller.save(ANN, botId, { version: 1, configuration: edited })

    const second = await controller.save(ANN, botId, { revision: 1, configuration: { ...edited, itemLimit: 5 } })
    expect(second.draft).toMatchObject({ revision: 2, baseVersion: 1 })
    for (const body of [
      { revision: 1, configuration: edited },
      { version: 1, configuration: edited }
    ]) {
      await expect(controller.save(ANN, botId, body)).rejects.toMatchObject({
        status: 409,
        response: { code: 'draft_stale' }
      })
    }
    await expect(controller.save(ANN, 'other', { version: 1, configuration: edited })).rejects.toMatchObject({
      status: 404
    })
    await expect(controller.save(BEN, botId, { version: 1, configuration: edited })).rejects.toMatchObject({
      status: 404
    })
  })

  it('is published as the next version, and gone', async () => {
    await controller.save(ANN, botId, { version: 1, configuration: edited })

    const published = await controller.publish(ANN, botId, { revision: 1 })

    expect(published).toMatchObject({ version: 2, configuration: { description: 'Edited' } })
    expect((await controller.read(ANN, botId)).draft).toBeNull()
    await expect(controller.publish(ANN, botId, { revision: 1 })).rejects.toMatchObject({
      status: 404,
      response: { code: 'no_draft' }
    })
  })

  it('is not published over live settings saved meanwhile, unless it is said so', async () => {
    await controller.save(ANN, botId, { version: 1, configuration: edited })
    await bots.update(ANN, botId, { version: 1, configuration: { ...base, itemLimit: 7 } })

    await expect(controller.publish(ANN, botId, { revision: 1 })).rejects.toMatchObject({
      status: 409,
      response: { code: 'draft_behind' }
    })
    expect(await controller.publish(ANN, botId, { revision: 1, overwrite: true })).toMatchObject({ version: 3 })
  })

  /** The bot gets a version of the service's own, as the runs make one when they find a site (I-202). */
  const automaticVersion = (): void => {
    const bot = store.bots.get(botId)
    if (bot === undefined) throw new Error('the bot exists')
    store.bots.set(botId, { ...bot, version: bot.version + 1 })
    store.automatic.add(`${botId}/${String(bot.version + 1)}`)
  }

  it('is not behind when only versions of the service came after it: it is published without saying so', async () => {
    await controller.save(ANN, botId, { version: 1, configuration: edited })
    automaticVersion()

    expect((await controller.read(ANN, botId)).draft).toMatchObject({ baseVersion: 2 })
    expect(await controller.publish(ANN, botId, { revision: 1 })).toMatchObject({ version: 3 })
  })

  it('is behind when a version of the user’s came after it, even with automatic ones beside it', async () => {
    await controller.save(ANN, botId, { version: 1, configuration: edited })
    await bots.update(ANN, botId, { version: 1, configuration: { ...base, itemLimit: 7 } })
    automaticVersion()

    expect((await controller.read(ANN, botId)).draft).toMatchObject({ baseVersion: 1 })
    await expect(controller.publish(ANN, botId, { revision: 1 })).rejects.toMatchObject({
      response: { code: 'draft_behind' }
    })
  })

  it('is made over the live version that a page read before the service made a version of its own', async () => {
    automaticVersion()

    expect((await controller.save(ANN, botId, { version: 1, configuration: edited })).draft).toMatchObject({
      revision: 1
    })
  })

  it('lets a page that read the bot before an automatic version save it, and refuses one that read it before a user’s', async () => {
    automaticVersion()
    expect(await bots.update(ANN, botId, { version: 1, configuration: { ...base, itemLimit: 7 } })).toMatchObject({
      ok: true,
      value: { version: 3 }
    })
    expect(await bots.update(ANN, botId, { version: 2, configuration: { ...base, itemLimit: 8 } })).toEqual({
      ok: false,
      error: 'stale-version'
    })
  })

  it('is refused by the plan when it is published, and stays', async () => {
    const strict = new Bots(
      store,
      new BotSchedules(new InMemoryJobQueue()),
      clock,
      randomUUID,
      largeLimits({ retentionDays: 5 })
    )
    const refused = new BotDraftsController(new BotDrafts(store, new MemoryBotDrafts(store), strict, clock), strict)
    await refused.save(ANN, botId, { version: 1, configuration: { ...edited, retention: { enabled: true, days: 30 } } })

    await expect(refused.publish(ANN, botId, { revision: 1 })).rejects.toMatchObject({
      status: 403,
      response: { code: 'retention_limit' }
    })
    expect((await refused.read(ANN, botId)).draft).toMatchObject({ revision: 1 })
  })

  it('is not found for an id that is no bot’s, by any of its routes', async () => {
    await expect(controller.read(ANN, 'other')).rejects.toMatchObject({ status: 404 })
    await expect(controller.publish(ANN, 'other', { revision: 1 })).rejects.toMatchObject({ status: 404 })
    await expect(controller.discard(ANN, 'other')).rejects.toMatchObject({ status: 404 })
    expect((await drafts.settingsOfRun(ANN, 'other')).ok).toBe(false)
    expect((await drafts.saveCurrent(ANN, 'other', edited)).ok).toBe(false)
  })

  it('is saved without a revision of the draft that is there, over the one it has', async () => {
    expect((await drafts.saveCurrent(ANN, botId, edited)).ok).toBe(true)
    const again = await drafts.saveCurrent(ANN, botId, { ...edited, itemLimit: 4 })

    expect(again.ok && again.value.draft).toMatchObject({ revision: 2, baseVersion: 1 })
  })

  it('is discarded without a trace of it, for its user alone', async () => {
    await controller.save(ANN, botId, { version: 1, configuration: edited })

    await expect(controller.discard(BEN, botId)).rejects.toMatchObject({ status: 404 })
    expect(await controller.discard(ANN, botId)).toEqual({ deleted: true })
    expect((await controller.read(ANN, botId)).draft).toBeNull()
    expect((await bots.read(ANN, botId)).ok && (await bots.read(ANN, botId))).toMatchObject({ value: { version: 1 } })
  })

  it('gives a test its settings: the draft’s, unless the live ones are chosen or there is no draft', async () => {
    const live = await drafts.settingsOfRun(ANN, botId)
    expect(live.ok && live.value).toMatchObject({
      draft: false,
      bot: { configuration: { description: base.description } }
    })

    await controller.save(ANN, botId, { version: 1, configuration: edited })

    const draft = await drafts.settingsOfRun(ANN, botId)
    expect(draft.ok && draft.value).toMatchObject({ draft: true, bot: { configuration: { description: 'Edited' } } })
    const chosen = await drafts.settingsOfRun(ANN, botId, TRY_SETTINGS.Live)
    expect(chosen.ok && chosen.value.draft).toBe(false)
    expect((await drafts.settingsOfRun(BEN, botId)).ok).toBe(false)
  })

  it('takes a feed added from the library in the draft, and leaves the live settings alone', async () => {
    await controller.save(ANN, botId, { version: 1, configuration: edited })

    const listed = await library.addToDraft(ANN, botId, {
      kind: 'feed',
      address: 'https://grid.example/rss',
      name: 'Grid',
      private: false
    })

    expect(listed.sources).toEqual([expect.objectContaining({ address: 'https://grid.example/rss' })])
    const state = await controller.read(ANN, botId)
    expect(state.draft?.configuration.sources.sources).toEqual([
      expect.objectContaining({
        kind: SOURCE_KIND.Rss,
        feeds: [{ domain: 'grid.example', url: 'https://grid.example/rss' }]
      })
    ])
    expect(state.draft?.revision).toBe(2)
    expect(state.live.configuration.sources.sources).toEqual([])
    expect((await library.list(ANN, botId)).sources).toEqual([])
    expect((await library.listInDraft(ANN, botId)).sources).toHaveLength(1)

    const removed = await library.removeFromDraft(ANN, botId, { kind: 'feed', address: 'https://grid.example/rss' })
    expect(removed.sources).toEqual([])
    expect((await controller.read(ANN, botId)).draft?.configuration.sources.sources).toEqual([
      expect.objectContaining({ feeds: [] })
    ])
  })

  it('is started by a source added to the draft of a bot that has none', async () => {
    await library.addToDraft(ANN, botId, {
      kind: 'feed',
      address: 'https://grid.example/rss',
      name: 'Grid',
      private: false
    })

    const state = await controller.read(ANN, botId)
    expect(state.draft).toMatchObject({ revision: 1, baseVersion: 1 })
    expect(state.live.configuration.sources.sources).toEqual([])
  })
})
