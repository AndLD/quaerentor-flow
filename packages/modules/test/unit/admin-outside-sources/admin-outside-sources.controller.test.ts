import { NotFoundException } from '@nestjs/common'
import { NO_COUNTS_SHOWN, PERMISSION } from '@quaerentor/contracts'
import { type AuditedCall, auditedOf, requiredOf } from '../../../src/access/index.js'
import { AdminOutsideSourcesModule } from '../../../src/admin-outside-sources/admin-outside-sources.module.js'
import {
  OUTSIDE_SOURCES_ADMIN,
  OutsideSourcesAdmin
} from '../../../src/admin-outside-sources/application/outside-sources-admin.js'
import { AdminOutsideSourcesController } from '../../../src/admin-outside-sources/interfaces/admin-outside-sources.controller.js'
import { InMemoryFetcherStates, InMemoryOutsideCounts, InMemoryTurns } from '../../../src/queue/index.js'
import type { LimitSettings } from '../../../src/search/application/outside-limits.js'
import type { SourceLimit } from '../../../src/search/domain/outside-limit.js'

const at = new Date('2026-12-30T10:00:00Z')

class Table implements LimitSettings {
  rows = new Map<string, SourceLimit>()
  all = (): Promise<ReadonlyMap<string, SourceLimit>> => Promise.resolve(new Map(this.rows))
  set(source: string, limit: SourceLimit): Promise<void> {
    this.rows.set(source, limit)
    return Promise.resolve()
  }
  remove = (source: string): Promise<boolean> => Promise.resolve(this.rows.delete(source))
}

const limit = { pause: null, perMinute: 5, perHour: null, atOnce: null, tries: 2 }

const controllerOf = (turns = new InMemoryTurns()): AdminOutsideSourcesController =>
  new AdminOutsideSourcesController(
    new OutsideSourcesAdmin(
      new Table(),
      { read: () => Promise.resolve({ version: 0, servers: [], rules: {} }) },
      new InMemoryOutsideCounts(),
      turns,
      new InMemoryFetcherStates(),
      { now: () => at }
    )
  )

describe("the outside sources of the admin area, as the API's routes", () => {
  it.each([[undefined], ['redis://localhost:9']])(
    'builds the service from the database, the clock and a Redis of %s',
    (redis) => {
      const providers = Reflect.getMetadata('providers', AdminOutsideSourcesModule) as {
        provide: unknown
        useFactory?: (...services: unknown[]) => unknown
      }[]
      const provider = providers.find((each) => each.provide === OUTSIDE_SOURCES_ADMIN)
      expect(provider?.useFactory?.({}, { now: () => at }, redis)).toBeInstanceOf(OutsideSourcesAdmin)
    }
  )

  it('names the one permission of every route', () => {
    for (const name of ['list', 'set', 'reset', 'endPause'] as const) {
      expect(
        requiredOf(AdminOutsideSourcesController, Reflect.get(AdminOutsideSourcesController.prototype, name))
      ).toEqual([PERMISSION.OutsideManage])
    }
  })

  it('answers the sources, sets a limit, and puts the default back', async () => {
    const controller = controllerOf()
    expect((await controller.list()).sources[0]?.id).toBe('google-news')
    expect(await controller.set('feeds.example', limit)).toMatchObject({ id: 'feeds.example', changed: true, limit })
    expect(await controller.reset('feeds.example')).toMatchObject({ changed: false })
  })

  it('answers 404 for a source that is no name or host, for a default that was never changed, and for a pause that is not on', async () => {
    const controller = controllerOf()
    expect(() => controller.set('https://feeds.example/rss?token=1', limit)).toThrow(NotFoundException)
    expect(() => controller.reset('a/b')).toThrow(NotFoundException)
    await expect(controller.reset('feeds.example')).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.endPause('feeds.example')).rejects.toBeInstanceOf(NotFoundException)
  })

  it('has no counts for a source that was not asked', async () => {
    expect((await controllerOf().list()).sources[0]?.day).toEqual(NO_COUNTS_SHOWN)
  })

  it('ends the pause of a source that a refusal paused, and answers the source with none', async () => {
    const turns = new InMemoryTurns()
    await turns.pause({ source: 'feeds.example', key: '' }, 'main', at.getTime() + 60_000)

    expect(await controllerOf(turns).endPause('feeds.example')).toMatchObject({
      id: 'feeds.example',
      pausedUntil: null
    })
  })

  it('tells the audit log the source by its name and a set limit by its numbers, and nothing else', () => {
    const entry = (handler: string, rest: Partial<AuditedCall>): unknown => {
      const audit = auditedOf(
        (AdminOutsideSourcesController.prototype as unknown as Record<string, object>)[handler] as object
      )
      return (
        audit && {
          action: audit.action,
          ...(audit.of({ params: {}, body: undefined, ...rest } as AuditedCall) as object)
        }
      )
    }

    expect(entry('set', { params: { source: 'feeds.example' }, body: limit })).toEqual({
      action: 'outside_limit.set',
      type: 'outside_source',
      id: 'feeds.example',
      change: limit
    })
    expect(entry('reset', { params: { source: 'feeds.example' } })).toEqual({
      action: 'outside_limit.reset',
      type: 'outside_source',
      id: 'feeds.example'
    })
    expect(entry('endPause', {})).toEqual({ action: 'outside_pause.end', type: 'outside_source', id: null })
  })
})
