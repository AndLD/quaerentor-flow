import 'reflect-metadata'
import { INCIDENTS, Incidents, IncidentsModule, SupportModule, SupportReportsModule } from '../../src/support/index.js'
import { PrismaIncidentStore } from '../../src/support/infrastructure/prisma-incident-store.js'
import { IncidentsConsumer } from '../../src/support/interfaces/incidents.consumer.js'

describe('the module support (task 18.1)', () => {
  it('serves its two halves, the reports and the incidents, each a module of its own', () => {
    expect(Reflect.getMetadata('imports', SupportModule)).toEqual([SupportReportsModule, IncidentsModule])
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
