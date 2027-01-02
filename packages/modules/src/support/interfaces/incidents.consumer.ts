import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { SUPPORT_TASK, supportQueue } from '@quaerentor/contracts'
import { describeError, type JobQueue, type Logger, PassingFailure } from '@quaerentor/kernel'
import { JOB_QUEUE, LOGGER } from '../../nest/index.js'
import { INCIDENTS, type Incidents } from '../application/incidents.js'

/** The sweep of the incidents: the quiet ones closed and the old ones cleaned up, every ten minutes. */
export const INCIDENT_SWEEP_ID = 'incidents-sweep'
const SWEEP_SCHEDULE = { cron: '*/10 * * * *', timeZone: 'UTC' } as const

/**
 * The API's consumer of the queue `support` (task 18.3): each failure that a module told of is counted on its incident, and the sweep runs on
 * its schedule. A failure of the store is tried again by the queue; a job of this queue that fails for good tells of no incident of its own, or it
 * would loop (the composition leaves this queue out of the watch of dead letters).
 */
@Injectable()
export class IncidentsConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(INCIDENTS) private readonly incidents: Incidents,
    @Inject(LOGGER) private readonly log: Logger
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.schedule(supportQueue, INCIDENT_SWEEP_ID, SWEEP_SCHEDULE, { task: SUPPORT_TASK.Sweep })
    await this.queue.consume(supportQueue, async ({ payload }) => {
      try {
        if (payload.task === SUPPORT_TASK.Sweep) {
          const { closed, deleted } = await this.incidents.sweep()
          if (closed.length > 0 || deleted > 0)
            this.log.info({ closed: closed.length, deleted }, 'the incidents were swept')
          return
        }
        const { counted, incident } = await this.incidents.record(payload.signal)
        this.log.info({ incidentId: incident.id, counted, severity: incident.severity }, 'an incident was counted')
      } catch (error) {
        throw new PassingFailure(describeError(error))
      }
    })
  }
}
