import { randomUUID } from 'node:crypto'
import { SUPPORT_TASK, supportJobSchema, supportQueue } from '@quaerentor/contracts'
import {
  describeError,
  type IncidentReporter,
  type IncidentSignal,
  type JobQueue,
  type Logger
} from '@quaerentor/kernel'

/** The tries of a job that records an incident: a store that is down a moment is tried again; after them the failure is dropped. */
const RECORD_RETRY = { attempts: 3, backoffMs: 2_000 } as const

/**
 * The adapter of `IncidentReporter` (record 0010): a failure is sent to the queue `support`, which the API's consumer records. It waits for
 * nothing and never throws: a signal that is no fingerprint (a sentence where a name goes) or a queue that is down is a line of the log, and what
 * failed goes on as it would have.
 */
export class IncidentQueueReporter implements IncidentReporter {
  constructor(
    private readonly queue: JobQueue,
    private readonly log: Logger
  ) {}

  report(signal: IncidentSignal): void {
    try {
      const job = supportJobSchema.safeParse({ task: SUPPORT_TASK.Record, signal })
      if (!job.success) {
        // Only the words of the fingerprint are named: never an id of a person
        this.log.warn(
          { source: signal.source, issues: job.error.issues.length },
          'an incident was not told: its signal is not valid'
        )
        return
      }
      this.queue
        .send(supportQueue, job.data, { id: `incident-${randomUUID()}`, retry: RECORD_RETRY })
        .catch((error: unknown) => {
          this.dropped(signal, error)
        })
    } catch (error) {
      this.dropped(signal, error)
    }
  }

  private dropped({ source, kind, place }: IncidentSignal, error: unknown): void {
    try {
      this.log.warn({ source, kind, place, error: describeError(error) }, 'an incident was not told')
    } catch {
      // Not even the log: the failure it told of goes on as it would have
    }
  }
}
