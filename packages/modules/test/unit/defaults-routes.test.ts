import { jest } from '@jest/globals'
import { AUDIT_ACTION, AUDIT_TARGET, type PlanLimits } from '@quaerentor/contracts'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import { AdminDefaultsModule } from '../../src/admin-defaults/admin-defaults.module.js'
import { DEFAULTS_OF_ADMIN, DefaultsOfAdmin } from '../../src/admin-defaults/application/defaults-admin.js'
import { DefaultsController } from '../../src/admin-defaults/interfaces/defaults.controller.js'
import { UserLimits } from '../../src/plans/index.js'

const NOW = new Date('2026-12-23T12:00:00Z')
const LIMITS: PlanLimits = {
  bots: 3,
  topicsPerBot: 4,
  runsPer24Hours: 5,
  fixedItemsPerBot: 1,
  retentionDays: 30,
  dataRequestTestsPerDay: 50,
  sentenceLength: 500,
  guestsPerBot: 1
}

describe('the routes of the defaults of the service', () => {
  const controllerOf = (found: boolean): DefaultsController =>
    new DefaultsController({
      read: () => Promise.resolve('figures'),
      changeSchedule: () => Promise.resolve(),
      changeNewBotSearch: () => Promise.resolve(),
      changePlanLimits: () => Promise.resolve(found)
    } as unknown as DefaultsOfAdmin)

  it('reads, changes the schedule and the limits of a plan that is there, and answers 404 for one that is not', async () => {
    const controller = controllerOf(true)

    expect(await controller.read()).toBe('figures')
    expect(await controller.changeSchedule({ times: ['08:00'] })).toEqual({ changed: true })
    expect(await controller.changeNewBotSearch({ googleNews: true, bingNews: true })).toEqual({ changed: true })
    expect(await controller.changePlanLimits('free', LIMITS)).toEqual({ changed: true })
    await expect(controllerOf(false).changePlanLimits('gone', LIMITS)).rejects.toThrow('No such plan')
  })

  it('names each change for the audit log with what it was done to, and the numbers set', () => {
    const handlers = DefaultsController.prototype
    const audit = (
      handler: 'changeSchedule' | 'changePlanLimits' | 'changeNewBotSearch'
    ): ReturnType<typeof auditedOf> => auditedOf(Reflect.get(handlers, handler))
    const call = { params: { planId: 'free' }, body: LIMITS, answer: undefined, note: {} }

    expect(audit('changeSchedule')?.action).toBe(AUDIT_ACTION.DefaultsSchedule)
    expect(audit('changeSchedule')?.of({ ...call, body: { times: ['08:00'] } })).toEqual({
      type: AUDIT_TARGET.Defaults,
      id: 'schedule',
      change: { times: ['08:00'] }
    })
    expect(audit('changeNewBotSearch')?.action).toBe(AUDIT_ACTION.DefaultsNewBotSearch)
    expect(audit('changeNewBotSearch')?.of({ ...call, body: { googleNews: false, bingNews: true } })).toEqual({
      type: AUDIT_TARGET.Defaults,
      id: 'new-bot-search',
      change: { googleNews: false, bingNews: true }
    })
    expect(audit('changePlanLimits')?.action).toBe(AUDIT_ACTION.DefaultsPlanLimits)
    expect(audit('changePlanLimits')?.of(call)).toEqual({
      type: AUDIT_TARGET.Defaults,
      id: 'plan:free',
      change: LIMITS
    })
    expect(audit('changePlanLimits')?.of({ ...call, params: {} })).toEqual({
      type: AUDIT_TARGET.Defaults,
      id: 'plan:',
      change: LIMITS
    })
  })

  it('is made from the process’s store, which it reads and saves the schedule, the search services and the limits in', async () => {
    const upserts: unknown[] = []
    let row: { schedule: unknown; newBotSearch?: unknown; planLimits: unknown } | null = null
    const database = {
      serviceDefaults: {
        findUnique: () => Promise.resolve(row),
        upsert: (change: { create: { schedule?: unknown; newBotSearch?: unknown; planLimits?: unknown } }) => {
          upserts.push(change)
          row = {
            schedule: change.create.schedule ?? null,
            newBotSearch: change.create.newBotSearch ?? null,
            planLimits: change.create.planLimits ?? {}
          }
          return Promise.resolve()
        }
      }
    }
    const factory = (
      Reflect.getMetadata('providers', AdminDefaultsModule) as {
        provide: symbol
        useFactory: (...services: unknown[]) => unknown
      }[]
    ).find(({ provide }) => provide === DEFAULTS_OF_ADMIN)?.useFactory
    const limits = new UserLimits(
      { recordOf: jest.fn(), countBots: jest.fn(), countRuns: jest.fn(), saveOverride: jest.fn() } as never,
      { now: () => NOW }
    )
    const admin = factory?.(database, limits, { now: () => NOW }) as DefaultsOfAdmin

    expect(admin).toBeInstanceOf(DefaultsOfAdmin)
    await admin.changeSchedule({ times: ['06:00'] })
    await admin.changeNewBotSearch({ googleNews: false, bingNews: true })
    expect(await admin.read()).toMatchObject({ newBotSearch: { googleNews: false, bingNews: true } })
    expect(await admin.changePlanLimits('free', LIMITS)).toBe(true)

    expect(upserts).toMatchObject([
      { create: { schedule: { times: ['06:00'] }, updatedAt: NOW } },
      { create: { newBotSearch: { googleNews: false, bingNews: true }, updatedAt: NOW } },
      { create: { planLimits: { free: LIMITS }, updatedAt: NOW } }
    ])
  })
})
