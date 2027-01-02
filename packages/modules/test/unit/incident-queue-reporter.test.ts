import { jest } from '@jest/globals'
import { SUPPORT_TASK, supportQueue } from '@quaerentor/contracts'
import { INCIDENT_SOURCE, type IncidentSignal, type JobQueue, type Logger } from '@quaerentor/kernel'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { IncidentQueueReporter } from '../../src/support/infrastructure/incident-queue-reporter.js'
import { watchDeadLettersOf } from '../../src/support/infrastructure/incident-composition.js'

const at = new Date(Date.UTC(2027, 0, 10, 12, 0))
const signal = {
  source: INCIDENT_SOURCE.Stage,
  kind: 'TypeError',
  place: 'search',
  userId: '0c4d2f3a-52a3-4d0c-9b55-2bf4d6f0b6a1',
  at
}

const recordingLog = (): Logger & { readonly warned: Record<string, unknown>[] } => {
  const warned: Record<string, unknown>[] = []
  return {
    warned,
    debug: () => undefined,
    info: () => undefined,
    warn: (fields) => warned.push(fields),
    error: () => undefined
  }
}

/** A queue of which only `send` is asked, doing what the test says. */
const queueSending = (send: JobQueue['send']): JobQueue => ({ send }) as unknown as JobQueue

describe('the reporter of incidents by the queue (task 18.3)', () => {
  it('sends the failure to the queue support as a job to record', async () => {
    const queue = new InMemoryJobQueue()
    const recorded: unknown[] = []
    await queue.consume(supportQueue, ({ payload }) => {
      recorded.push(payload)
      return Promise.resolve()
    })

    new IncidentQueueReporter(queue, recordingLog()).report(signal)
    await new Promise((resolve) => setImmediate(resolve))
    await queue.runPending()

    expect(recorded).toEqual([{ task: SUPPORT_TASK.Record, signal }])
  })

  it('drops a signal whose kind is a sentence, with a line that names no person', () => {
    const log = recordingLog()
    const sent = jest.fn<JobQueue['send']>()
    new IncidentQueueReporter(queueSending(sent), log).report({ ...signal, kind: 'the user wrote this' })

    expect(sent).not.toHaveBeenCalled()
    expect(log.warned).toEqual([{ source: INCIDENT_SOURCE.Stage, issues: 1 }])
  })

  it('fails nothing when the queue refuses the job, and logs it', async () => {
    const log = recordingLog()
    const reporter = new IncidentQueueReporter(
      queueSending(() => Promise.reject(new Error('Redis is down'))),
      log
    )

    expect(() => {
      reporter.report(signal)
    }).not.toThrow()
    await new Promise((resolve) => setImmediate(resolve))

    expect(log.warned).toEqual([{ source: 'stage', kind: 'TypeError', place: 'search', error: 'Redis is down' }])
  })

  it('fails nothing when the queue throws at once, nor when the log throws too', () => {
    const throwing = (): never => {
      throw new Error('broken')
    }
    const log = { ...recordingLog(), warn: throwing }

    expect(() => {
      new IncidentQueueReporter(queueSending(throwing), log).report(signal)
    }).not.toThrow()
  })
})

describe('the watch of the dead letters (task 18.3)', () => {
  const failing = { name: 'a-queue', parse: (value: unknown) => value }

  it('tells of a job that failed for good as an incident of its queue, by the class of its error', async () => {
    const queue = new InMemoryJobQueue()
    const report = jest.fn<(signal: IncidentSignal) => void>()
    watchDeadLettersOf(queue, { report })
    await queue.consume(failing, () => Promise.reject(new TypeError('x is undefined')))
    await queue.send(failing, {}, { id: 'one' })
    await queue.runPending()

    expect(report).toHaveBeenCalledWith({
      source: INCIDENT_SOURCE.Job,
      kind: 'TypeError',
      place: 'a-queue',
      at: expect.any(Date) as Date
    })
  })

  it('leaves out the queue support, whose own failure would tell of itself again and again', async () => {
    const queue = new InMemoryJobQueue()
    const report = jest.fn<(signal: IncidentSignal) => void>()
    watchDeadLettersOf(queue, { report })
    await queue.consume(supportQueue, () => Promise.reject(new TypeError('the store is down')))
    await queue.send(supportQueue, { task: SUPPORT_TASK.Sweep }, { id: 'sweep' })
    await queue.runPending()

    expect(report).not.toHaveBeenCalled()
    await expect(queue.deadLetters(supportQueue)).resolves.toHaveLength(1)
  })

  it('lets nothing that the watcher throws fail the queue', async () => {
    const queue = new InMemoryJobQueue()
    queue.watchDeadLetters(() => {
      throw new Error('the watcher broke')
    })
    await queue.consume(failing, () => Promise.reject(new TypeError('x')))
    await queue.send(failing, {}, { id: 'one' })

    await expect(queue.runPending()).resolves.toBeUndefined()
    await expect(queue.deadLetters(failing)).resolves.toHaveLength(1)
  })
})
