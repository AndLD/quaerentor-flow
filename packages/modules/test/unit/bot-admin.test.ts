import { ADMIN_BOTS_PAGE_SIZE, adminBotDetailSchema, PERMISSION } from '@quaerentor/contracts'
import { requiredOf } from '../../src/access/index.js'
import { AdminBotsModule } from '../../src/admin-bots/admin-bots.module.js'
import { failed, succeeded } from '@quaerentor/kernel'
import { BOT_ADMIN, BotAdmin } from '../../src/admin-bots/application/bot-admin.js'
import type { AdminBotRecord, BotAdminStore } from '../../src/admin-bots/application/bot-admin-store.js'
import { AdminBotsController } from '../../src/admin-bots/interfaces/admin-bots.controller.js'
import { ADMIN_BOT_HISTORY, AdminBotHistory } from '../../src/admin-bots/application/admin-bot-history.js'
import type { Bots } from '../../src/bots/index.js'
import type { RunClearing } from '../../src/admin-bots/application/run-clearing.js'
import type { RunReports } from '../../src/publishing/index.js'
import { RUN_FAILURE, type RunFailure, type Runs } from '../../src/runs/index.js'
import { ownerConfiguration } from '../support/owner-configuration.js'

const at = new Date('2026-12-17T10:00:00Z')
const ownerOf = (id: string): object => ({ id, language: 'en', timeZone: 'UTC' })
const idOf = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const recordOf = (n: number): AdminBotRecord => ({
  id: idOf(n),
  name: `Bot ${String(n)}`,
  state: 'active',
  version: 1,
  runnerGroup: 'default',
  ownerId: idOf(900),
  ownerEmail: 'ann@example.com',
  createdAt: new Date(at.getTime() - n * 1000),
  updatedAt: at
})

/** The bots whose run is refused, and why. */
const RUN_REFUSED: Record<string, RunFailure | undefined> = {
  [idOf(1)]: RUN_FAILURE.Running,
  [idOf(7)]: RUN_FAILURE.Previewing,
  [idOf(4)]: RUN_FAILURE.Limit,
  [idOf(5)]: RUN_FAILURE.Blocked,
  [idOf(6)]: RUN_FAILURE.Deleting,
  [idOf(8)]: RUN_FAILURE.NoLiveChannel,
  [idOf(9)]: RUN_FAILURE.ChannelOff
}

function setUp(count = 3): { admin: BotAdmin; seen: string[]; controller: AdminBotsController } {
  const records = Array.from({ length: count }, (_, n) => recordOf(n + 1))
  const store: BotAdminStore = {
    page: (_search, after, size) =>
      Promise.resolve(records.filter(({ createdAt }) => after === null || createdAt < after.createdAt).slice(0, size)),
    find: (botId) => Promise.resolve(records.find(({ id }) => id === botId) ?? null)
  }
  const seen: string[] = []
  const done = (name: string) => (owner: { id: string }, botId: string) => {
    seen.push(`${name} ${owner.id} ${botId}`)
    return Promise.resolve(botId === idOf(2) ? failed('not-found') : succeeded(true))
  }
  const bots = {
    pause: done('pause'),
    resume: done('resume'),
    // A field that the page does not name, as a version of the service that is not yet built would add to the configuration
    configurationOf: (botId: string) =>
      Promise.resolve(botId === idOf(1) ? { ...ownerConfiguration, anotherNewField: 'not sent' } : null)
  } as unknown as Bots
  const runs = {
    runNowByAdmin: (owner: { id: string }, botId: string) => {
      seen.push(`run ${owner.id} for an admin`)
      return Promise.resolve(
        RUN_REFUSED[botId]
          ? failed({ failure: RUN_REFUSED[botId], skippedRunId: `skipped-${botId}` })
          : succeeded({
              id: 'run',
              botId,
              trigger: 'manual',
              state: 'queued',
              botVersion: 1,
              stages: {},
              createdAt: at,
              updatedAt: at
            })
      )
    },
    list: () => Promise.resolve(succeeded([]))
  } as unknown as Runs
  const reports = {
    of: (_owner: unknown, _botId: string, runId: string) =>
      Promise.resolve(
        runId === idOf(7)
          ? {
              run: {
                id: runId,
                botId: idOf(1),
                trigger: 'manual',
                state: 'queued',
                botVersion: 1,
                stages: {},
                createdAt: at,
                updatedAt: at
              },
              topics: [],
              kept: [],
              posts: []
            }
          : null
      )
  } as unknown as RunReports
  const clearing = {
    clear: (...asked: unknown[]) => {
      seen.push(`clear ${JSON.stringify(asked)}`)
      return Promise.resolve({ refused: 'not-found' })
    }
  } as unknown as RunClearing
  const admin = new BotAdmin(store, bots, runs, reports, clearing)
  return { admin, seen, controller: new AdminBotsController(admin, {} as unknown as AdminBotHistory) }
}

describe('the bots of the admin area', () => {
  it('lists a page of the bots with a cursor to the next, and none on the last page', async () => {
    const { admin } = setUp(ADMIN_BOTS_PAGE_SIZE + 1)

    const first = await admin.search({})
    expect(first.bots).toHaveLength(ADMIN_BOTS_PAGE_SIZE)
    expect(first.next).not.toBeNull()
    expect(first.bots[0]).toMatchObject({ owner: { id: idOf(900), email: 'ann@example.com' }, runnerGroup: 'default' })
    const second = await admin.search({ after: first.next ?? undefined })
    expect(second.bots).toHaveLength(1)
    expect(second.next).toBeNull()
  })

  it('opens a bot with what its page shows of the configuration, and none that is not there or has none', async () => {
    const { admin } = setUp()

    const detail = await admin.detail(idOf(1))
    expect(detail).toMatchObject({
      bot: { id: idOf(1) },
      configuration: {
        topics: ownerConfiguration.topics.map(({ name, itemLimit }) => ({ name, ...(itemLimit && { itemLimit }) })),
        channels: ['@owner_channel'],
        itemLimit: ownerConfiguration.itemLimit,
        schedule: ownerConfiguration.schedule,
        timeZone: ownerConfiguration.timeZone,
        fixedItems: ownerConfiguration.topics.reduce((sum, topic) => sum + topic.fixedItems.length, 0)
      }
    })
    expect(adminBotDetailSchema.safeParse(detail).success).toBe(true)
    expect(await admin.detail(idOf(2))).toBeNull()
    expect(await admin.detail(idOf(99))).toBeNull()
  })

  it("names the fields of a bot's page one by one, so that a field of the configuration that is not named is never sent (I-216)", async () => {
    const { admin } = setUp()

    const shown = (await admin.detail(idOf(1)))?.configuration
    expect(Object.keys(shown ?? {}).sort()).toEqual([
      'channels',
      'fixedItems',
      'itemLimit',
      'reviewBeforePublishing',
      'reviewRules',
      'schedule',
      'tags',
      'timeZone',
      'topics'
    ])
    const text = JSON.stringify(await admin.detail(idOf(1)))
    for (const hidden of [
      'anotherNewField',
      'pravda.com.ua',
      'bank.gov.ua',
      ownerConfiguration.description,
      ...ownerConfiguration.include.flatMap(({ queries }) => queries),
      ...ownerConfiguration.languageNotes
    ]) {
      expect([hidden, text.includes(hidden)]).toEqual([hidden, false])
    }
  })

  it("acts in the owner's name, and answers nothing for a bot that is not there or whose owner's action is refused", async () => {
    const { admin, seen } = setUp()

    expect(await admin.pause(idOf(1))).toMatchObject({ id: idOf(1) })
    expect(await admin.resume(idOf(3))).toMatchObject({ id: idOf(3) })
    expect(await admin.pause(idOf(2))).toBeNull()
    expect(await admin.pause(idOf(99))).toBeNull()
    expect(await admin.run(idOf(1))).toEqual({
      ok: false,
      error: { failure: RUN_FAILURE.Running, skippedRunId: `skipped-${idOf(1)}` }
    })
    expect(await admin.run(idOf(3))).toMatchObject({ ok: true })
    expect(await admin.run(idOf(99))).toEqual({ ok: false, error: { failure: RUN_FAILURE.NotFound } })
    expect(seen).toContain(`run ${idOf(900)} for an admin`)
    expect(await admin.runsOf(idOf(1))).toEqual([])
    expect(await admin.runsOf(idOf(99))).toBeNull()
    expect(await admin.report(idOf(99), idOf(5))).toBeNull()
    expect(await admin.report(idOf(1), idOf(5))).toBeNull()
    expect(seen).toContain(`pause ${idOf(900)} ${idOf(1)}`)
  })

  it('answers its routes with the HTTP error of a refusal', async () => {
    const { controller } = setUp(9)

    expect(() => controller.read('not-an-id')).toThrow('No such bot')
    await expect(controller.read(idOf(2))).rejects.toMatchObject({ status: 404 })
    await expect(controller.pause(idOf(2))).rejects.toMatchObject({ status: 404 })
    const kept: unknown[] = []
    const refused = (entry: unknown): void => {
      kept.push(entry)
    }
    await expect(controller.run(idOf(1), refused)).rejects.toMatchObject({ status: 409 })
    await expect(controller.run(idOf(99), refused)).rejects.toMatchObject({ status: 404 })
    await expect(controller.run(idOf(4), refused)).rejects.toMatchObject({ status: 429 })
    await expect(controller.run(idOf(5), refused)).rejects.toMatchObject({ response: { code: 'bot_owner_blocked' } })
    await expect(controller.run(idOf(6), refused)).rejects.toMatchObject({ response: { code: 'bot_owner_deleting' } })
    await expect(controller.run(idOf(7), refused)).rejects.toMatchObject({ response: { code: 'preview_in_progress' } })
    await expect(controller.run(idOf(8), refused)).rejects.toMatchObject({ response: { code: 'no_live_channel' } })
    await expect(controller.run(idOf(9), refused)).rejects.toMatchObject({ response: { code: 'channel_off' } })
    // Only the refusals that leave a skipped run among the bot's are noted for the audit log, each with the id of that run (I-132)
    expect(kept).toEqual([
      { type: 'bot', id: idOf(1), change: { refused: 'running', runId: `skipped-${idOf(1)}` } },
      { type: 'bot', id: idOf(4), change: { refused: 'limit', runId: `skipped-${idOf(4)}` } },
      { type: 'bot', id: idOf(7), change: { refused: 'previewing', runId: `skipped-${idOf(7)}` } }
    ])
    await expect(controller.runs(idOf(99))).rejects.toMatchObject({ status: 404 })
    await expect(controller.report(idOf(1), idOf(5))).rejects.toMatchObject({ status: 404 })
    expect(await controller.runs(idOf(1))).toEqual({ runs: [] })
    expect(await controller.run(idOf(3), refused)).toMatchObject({ id: 'run', state: 'queued' })
  })

  it('answers the routes that succeed, and reports a run with its breakdown when the owner has it', async () => {
    const { controller } = setUp()

    expect((await controller.search({ search: 'bot' })).bots).toHaveLength(3)
    expect((await controller.read(idOf(1))).configuration).toMatchObject({ channels: ['@owner_channel'] })
    expect(await controller.resume(idOf(3))).toMatchObject({ id: idOf(3) })
    expect(await controller.report(idOf(1), idOf(7))).toMatchObject({ run: { id: idOf(7) }, topics: [], posts: [] })
  })

  it('passes the clearing of a run to its service in the name of the admin, and answers a refusal with its HTTP error', async () => {
    const { admin, seen, controller } = setUp()
    const admin1 = { id: idOf(800) } as never

    await expect(controller.clear(admin1, idOf(1), idOf(7), { confirm: true })).rejects.toMatchObject({ status: 404 })
    await expect(controller.clear(admin1, idOf(99), idOf(7), {})).rejects.toMatchObject({ status: 404 })
    expect(await admin.clear(idOf(800), idOf(99), idOf(7), false)).toEqual({ refused: 'not-found' })
    expect(seen.filter((line) => line.startsWith('clear'))).toEqual([
      `clear ${JSON.stringify([idOf(800), ownerOf(idOf(900)), idOf(1), idOf(7), true])}`
    ])
  })

  it('is made over the store by the provider of the module', () => {
    const providers = Reflect.getMetadata('providers', AdminBotsModule) as {
      provide: unknown
      useFactory?: (...services: unknown[]) => unknown
    }[]
    const provider = providers.find((each) => each.provide === BOT_ADMIN)

    expect(provider?.useFactory?.({}, {}, {}, {}, {}, {}, {})).toBeInstanceOf(BotAdmin)
  })

  it('makes the history of the versions over the history of the bots and the audit log', () => {
    const providers = Reflect.getMetadata('providers', AdminBotsModule) as {
      provide: unknown
      useFactory?: (...services: unknown[]) => unknown
    }[]
    const provider = providers.find((each) => each.provide === ADMIN_BOT_HISTORY)

    expect(provider?.useFactory?.({}, {})).toBeInstanceOf(AdminBotHistory)
  })

  it('answers the versions of a bot, and 404 for a bot or a version that is not there or not a number (I-205)', async () => {
    const BOT = idOf(1)
    const page = { versions: [], next: null }
    const history = {
      page: (botId: string, after?: number) => Promise.resolve(botId === BOT ? { ...page, next: after ?? null } : null),
      detail: (botId: string, version: number) =>
        Promise.resolve(botId === BOT && version === 2 ? ({ version } as never) : null)
    } as unknown as AdminBotHistory
    const versions = new AdminBotsController({} as unknown as BotAdmin, history)

    expect(await versions.versions(BOT, {})).toEqual(page)
    expect((await versions.versions(BOT, { after: 3 })).next).toBe(3)
    expect(await versions.version(BOT, '2')).toMatchObject({ version: 2 })
    await expect(versions.versions(idOf(2), {})).rejects.toThrow('No such bot')
    expect(() => versions.versions('x', {})).toThrow('No such bot')
    for (const bad of ['3', '0', 'x', '-1', '99999999999']) {
      await expect(versions.version(BOT, bad)).rejects.toThrow('No such version')
    }
  })

  it('names the permission of each route: view for the list, the page and the runs, manage for the actions', () => {
    const permission = (name: keyof AdminBotsController): readonly string[] =>
      requiredOf(AdminBotsController, Reflect.get(AdminBotsController.prototype, name))

    expect(permission('search')).toEqual([PERMISSION.BotsView])
    expect(permission('read')).toEqual([PERMISSION.BotsView])
    expect(permission('versions')).toEqual([PERMISSION.BotsView])
    expect(permission('version')).toEqual([PERMISSION.BotsView])
    for (const name of ['pause', 'resume', 'run'] as const) expect(permission(name)).toEqual([PERMISSION.BotsManage])
    expect(permission('runs')).toEqual([PERMISSION.RunsView])
    expect(permission('report')).toEqual([PERMISSION.RunsView])
    expect(permission('clear')).toEqual([PERMISSION.RunsManage])
  })
})
