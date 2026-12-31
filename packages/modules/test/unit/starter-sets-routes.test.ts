import { jest } from '@jest/globals'
import { AUDIT_ACTION, AUDIT_TARGET, STARTER_REFUSAL, STARTER_SET_MAX } from '@quaerentor/contracts'
import { failed, succeeded } from '@quaerentor/kernel'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import { AdminDefaultsModule } from '../../src/admin-defaults/admin-defaults.module.js'
import {
  STARTER_SETS_OF_ADMIN,
  StarterSetsOfAdmin,
  type StarterSetsStore
} from '../../src/admin-defaults/application/starter-sets-admin.js'
import { StarterSetsController } from '../../src/admin-defaults/interfaces/starter-sets.controller.js'
import { STARTER_NOT_FOUND } from '../../src/service-defaults/index.js'

const NOW = new Date('2026-12-31T12:00:00Z')
const SOURCE = '00000000-0000-4000-8000-0000000000c1'

describe('the starter sets of sources in the admin area (28.9)', () => {
  const storeOf = (overrides: Partial<StarterSetsStore> = {}): StarterSetsStore => ({
    read: () => Promise.resolve([{ language: 'uk', entries: [] }]),
    search: () => Promise.resolve([]),
    saveOrder: () => Promise.resolve(succeeded(true)),
    saveSource: () => Promise.resolve(succeeded(true)),
    ...overrides
  })
  const adminOf = (store: StarterSetsStore): StarterSetsOfAdmin => new StarterSetsOfAdmin(store, { now: () => NOW })

  describe('the service', () => {
    it('reads the sets with the most one holds, and searches the sources that may be added', async () => {
      const found = [{ id: SOURCE, kind: 'outlet' as const, address: 'dw.com', name: 'DW', given: true, languages: [] }]
      const admin = adminOf(storeOf({ search: () => Promise.resolve(found) }))

      expect(await admin.read()).toEqual({ max: STARTER_SET_MAX, sets: [{ language: 'uk', entries: [] }] })
      expect(await admin.search({ search: 'dw' })).toEqual({ candidates: found })
    })

    it('puts one language in a new order, and sets the languages of a source at the time of the change', async () => {
      const saveOrder = jest.fn<StarterSetsStore['saveOrder']>(() => Promise.resolve(succeeded(true)))
      const saveSource = jest.fn<StarterSetsStore['saveSource']>(() => Promise.resolve(succeeded(true)))
      const admin = adminOf(storeOf({ saveOrder, saveSource }))

      expect(await admin.reorder('uk', [SOURCE])).toEqual(succeeded(true))
      expect(await admin.setLanguages(SOURCE, ['uk', 'de'])).toEqual(succeeded(true))

      expect(saveOrder).toHaveBeenCalledWith('uk', [SOURCE])
      expect(saveSource).toHaveBeenCalledWith(SOURCE, ['uk', 'de'], NOW)
    })
  })

  describe('the routes', () => {
    const controllerOf = (store: Partial<StarterSetsStore> = {}): StarterSetsController =>
      new StarterSetsController(adminOf(storeOf(store)))

    it('read, search and answer a change that was made', async () => {
      const controller = controllerOf()

      expect(await controller.read()).toEqual({ max: STARTER_SET_MAX, sets: [{ language: 'uk', entries: [] }] })
      expect(await controller.search({})).toEqual({ candidates: [] })
      expect(await controller.changeSource(SOURCE, { languages: ['uk'] })).toEqual({ changed: true })
      expect(await controller.changeSet('uk', { entries: [SOURCE] })).toEqual({ changed: true })
    })

    it('answer 404 for an id that is none and a language that is not offered, before anything is asked of the store', async () => {
      const saveSource = jest.fn<StarterSetsStore['saveSource']>(() => Promise.resolve(succeeded(true)))
      const saveOrder = jest.fn<StarterSetsStore['saveOrder']>(() => Promise.resolve(succeeded(true)))
      const controller = controllerOf({ saveSource, saveOrder })

      await expect(controller.changeSource('not-an-id', { languages: [] })).rejects.toThrow('No such source')
      await expect(controller.changeSet('xx', { entries: [] })).rejects.toThrow('No such language')
      expect(saveSource).not.toHaveBeenCalled()
      expect(saveOrder).not.toHaveBeenCalled()
    })

    it('answer each refusal with its own status: not found 404, not given 422, a full or a changed set 409', async () => {
      const refusing = (error: string): StarterSetsController =>
        controllerOf({
          saveSource: () => Promise.resolve(failed(error as typeof STARTER_NOT_FOUND)),
          saveOrder: () => Promise.resolve(failed(error as typeof STARTER_REFUSAL.Changed))
        })

      await expect(refusing(STARTER_NOT_FOUND).changeSource(SOURCE, { languages: ['uk'] })).rejects.toMatchObject({
        status: 404
      })
      await expect(
        refusing(STARTER_REFUSAL.NotGiven).changeSource(SOURCE, { languages: ['uk'] })
      ).rejects.toMatchObject({ status: 422 })
      await expect(refusing(STARTER_REFUSAL.Full).changeSource(SOURCE, { languages: ['uk'] })).rejects.toMatchObject({
        status: 409
      })
      await expect(refusing(STARTER_REFUSAL.Changed).changeSet('uk', { entries: [] })).rejects.toMatchObject({
        status: 409
      })
    })

    it('name each change for the audit log with the language or the source it was done to', () => {
      const audit = (handler: 'changeSource' | 'changeSet'): ReturnType<typeof auditedOf> =>
        auditedOf(Reflect.get(StarterSetsController.prototype, handler))
      const call = { params: {}, body: undefined, answer: undefined, note: {} }

      expect(audit('changeSet')?.action).toBe(AUDIT_ACTION.DefaultsStarterSet)
      expect(audit('changeSet')?.of({ ...call, params: { language: 'de' }, body: { entries: [SOURCE] } })).toEqual({
        type: AUDIT_TARGET.Defaults,
        id: 'starter-set:de',
        change: { entries: [SOURCE] }
      })
      expect(audit('changeSource')?.action).toBe(AUDIT_ACTION.DefaultsStarterSource)
      expect(audit('changeSource')?.of({ ...call, params: { sourceId: SOURCE }, body: { languages: ['uk'] } })).toEqual(
        {
          type: AUDIT_TARGET.Defaults,
          id: `starter-source:${SOURCE}`,
          change: { languages: ['uk'] }
        }
      )
      expect(audit('changeSet')?.of({ ...call, body: { entries: [] } })).toMatchObject({ id: 'starter-set:' })
      expect(audit('changeSource')?.of({ ...call, body: { languages: [] } })).toMatchObject({ id: 'starter-source:' })
    })
  })

  it('is made from the process’s store, which reads the sets and the candidates and writes in a transaction', async () => {
    const calls: string[] = []
    const transaction = {
      $queryRaw: () => Promise.resolve([]),
      libraryEntry: { findUnique: () => Promise.resolve(null) },
      starterSetEntry: {
        findMany: () => Promise.resolve([]),
        deleteMany: () => Promise.resolve({ count: 0 }),
        update: () => Promise.resolve({})
      }
    }
    const database = {
      starterSetEntry: {
        findMany: () => {
          calls.push('sets')
          return Promise.resolve([])
        }
      },
      libraryEntry: {
        findMany: () => {
          calls.push('candidates')
          return Promise.resolve([])
        },
        findUnique: () => Promise.resolve(null)
      },
      $transaction: (run: (inner: typeof transaction) => unknown) => run(transaction)
    }
    const factory = (
      Reflect.getMetadata('providers', AdminDefaultsModule) as {
        provide: symbol
        useFactory: (...services: unknown[]) => unknown
      }[]
    ).find(({ provide }) => provide === STARTER_SETS_OF_ADMIN)?.useFactory
    const admin = factory?.(database, { now: () => NOW }) as StarterSetsOfAdmin

    expect(admin).toBeInstanceOf(StarterSetsOfAdmin)
    expect((await admin.read()).sets).toHaveLength(6)
    expect(await admin.search({ search: 'dw', kind: 'outlet' })).toEqual({ candidates: [] })
    expect(await admin.reorder('uk', [])).toEqual(succeeded(true))
    expect(await admin.setLanguages(SOURCE, ['uk'])).toEqual(failed(STARTER_NOT_FOUND))
    expect(calls).toEqual(['sets', 'candidates'])
  })
})
