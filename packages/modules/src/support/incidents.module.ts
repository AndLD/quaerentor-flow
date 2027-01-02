import { Module } from '@nestjs/common'
import type { Clock, Notifier } from '@quaerentor/kernel'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, NOTIFIER } from '../nest/index.js'
import { INCIDENTS, Incidents } from './application/incidents.js'
import { INCIDENT_STORE, type IncidentStore } from './application/incident-store.js'
import { PrismaIncidentStore } from './infrastructure/prisma-incident-store.js'
import { IncidentsConsumer } from './interfaces/incidents.consumer.js'

/**
 * The incidents (task 18.3): what the other modules tell of by the port `IncidentReporter` and the queue `support`, grouped by fingerprint, given a
 * severity, closed and cleaned up. This file and the files of `support` named `incident*` are 18.3's, so that it is built beside the reports (18.2)
 * with no file of both. The API serves it; the board (18.4) and the alarms (18.5) take `INCIDENTS`.
 */
@Module({
  providers: [
    {
      provide: INCIDENT_STORE,
      useFactory: (database: Database) => new PrismaIncidentStore(database),
      inject: [DATABASE]
    },
    {
      provide: INCIDENTS,
      useFactory: (store: IncidentStore, clock: Clock, notifier: Notifier) => new Incidents(store, clock, notifier),
      inject: [INCIDENT_STORE, CLOCK, NOTIFIER]
    },
    IncidentsConsumer
  ],
  exports: [INCIDENTS]
})
export class IncidentsModule {}

export { INCIDENTS, Incidents, type IncidentSweep } from './application/incidents.js'
export {
  INCIDENT_COUNTED,
  type IncidentCounted,
  type IncidentQuery,
  type RecordedIncident,
  type StoredIncident
} from './application/incident-store.js'
export { fingerprintOf, SERVICE_DOWN_KINDS } from './application/incident-rules.js'
export { IncidentQueueReporter } from './infrastructure/incident-queue-reporter.js'
export { incidentReporterProvider, watchDeadLettersOf } from './infrastructure/incident-composition.js'
