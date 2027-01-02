import 'reflect-metadata'
import { PERMISSION } from '@quaerentor/contracts'
import { requiredOf } from '../../src/access/index.js'
import {
  INCIDENTS,
  Incidents,
  IncidentsModule,
  SUPPORT_ADMIN_REPORTS,
  SupportAdminModule,
  SupportAdminReports,
  SupportModule,
  SupportReportsModule
} from '../../src/support/index.js'
import { PrismaSupportAdminStore } from '../../src/support/infrastructure/prisma-support-admin-store.js'
import { SupportAdminController } from '../../src/support/interfaces/support-admin.controller.js'
import { PrismaIncidentStore } from '../../src/support/infrastructure/prisma-incident-store.js'
import { IncidentsConsumer } from '../../src/support/interfaces/incidents.consumer.js'

describe('the module support (task 18.1)', () => {
  it('serves its two halves, the reports and the incidents, each a module of its own', () => {
    expect(Reflect.getMetadata('imports', SupportModule)).toEqual([
      SupportReportsModule,
      IncidentsModule,
      SupportAdminModule
    ])
  })
})

describe('the admins’ board of support (task 18.4)', () => {
  it('gives the store and the use cases of the reports, serves the controller, and takes the incidents', () => {
    expect(Reflect.getMetadata('controllers', SupportAdminModule)).toEqual([SupportAdminController])
    expect(Reflect.getMetadata('imports', SupportAdminModule)).toEqual([IncidentsModule])
    expect(Reflect.getMetadata('exports', SupportAdminModule)).toEqual([SUPPORT_ADMIN_REPORTS])
    const [store, reports] = Reflect.getMetadata('providers', SupportAdminModule) as [
      { useFactory: (database: unknown) => unknown },
      { useFactory: (store: unknown, clock: unknown, notifier: unknown) => unknown }
    ]
    expect(store.useFactory({})).toBeInstanceOf(PrismaSupportAdminStore)
    expect(reports.useFactory({}, { now: () => new Date() }, {})).toBeInstanceOf(SupportAdminReports)
  })

  it('asks support.view or support.manage of every read, and support.manage of every change', () => {
    const asked = (name: keyof SupportAdminController): unknown =>
      requiredOf(SupportAdminController, Reflect.get(SupportAdminController.prototype, name))
    const reads = [PERMISSION.SupportView, PERMISSION.SupportManage]
    for (const name of ['searchReports', 'report', 'searchIncidents', 'incident', 'cleanup'] as const)
      expect(asked(name)).toEqual(reads)
    for (const name of ['answer', 'setStatus', 'setSeverity', 'setCleanup'] as const)
      expect(asked(name)).toEqual([PERMISSION.SupportManage])
  })
})

describe('the module of the incidents (task 18.3)', () => {
  it('gives the store, the use cases and the consumer of the queue support, and exports the use cases', () => {
    expect(Reflect.getMetadata('exports', IncidentsModule)).toEqual([INCIDENTS])
    const [store, incidents, consumer] = Reflect.getMetadata('providers', IncidentsModule) as [
      { useFactory: (database: unknown) => unknown },
      { useFactory: (store: unknown, clock: unknown, notifier: unknown) => unknown },
      unknown
    ]
    expect(store.useFactory({})).toBeInstanceOf(PrismaIncidentStore)
    expect(incidents.useFactory({}, { now: () => new Date() }, {})).toBeInstanceOf(Incidents)
    expect(consumer).toBe(IncidentsConsumer)
  })
})
