import { supportQueue } from '@quaerentor/contracts'
import { INCIDENT_SOURCE, type IncidentReporter, type JobQueue, type Logger } from '@quaerentor/kernel'
import { INCIDENT_REPORTER, JOB_QUEUE, LOGGER } from '../../nest/index.js'
import { IncidentQueueReporter } from './incident-queue-reporter.js'

/**
 * Tells of each dead letter of this process's consumers as an incident of the source `job`, at the queue's name. The queue `support` is left
 * out: a job that records an incident and fails would tell of itself again and again.
 */
export function watchDeadLettersOf(queue: JobQueue, reporter: IncidentReporter): void {
  queue.watchDeadLetters(({ queue: name, kind, at, event }) => {
    if (name === supportQueue.name) return
    // The queue reported the error to Sentry already: the incident keeps its event, and reports nothing again
    reporter.report({
      source: INCIDENT_SOURCE.Job,
      kind,
      place: name,
      at,
      ...(event !== undefined && { sentryIssue: event })
    })
  })
}

/** What the composition root of the API and of the runner gives: the reporter of the process, with the dead letters of its queue watched. */
export const incidentReporterProvider = {
  provide: INCIDENT_REPORTER,
  useFactory: (queue: JobQueue, log: Logger): IncidentReporter => {
    const reporter = new IncidentQueueReporter(queue, log)
    watchDeadLettersOf(queue, reporter)
    return reporter
  },
  inject: [JOB_QUEUE, LOGGER]
}
