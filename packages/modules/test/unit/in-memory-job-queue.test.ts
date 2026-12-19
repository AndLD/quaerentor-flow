import {
  currentContext,
  DEFAULT_RUNNER_GROUP,
  PassingFailure,
  runInContext,
  stageQueueName,
  STAGE,
  type QueueDefinition
} from '@quaerentor/kernel'
import { InMemoryJobQueue } from '../../src/queue/index.js'

const jobs: QueueDefinition<string> = { name: 'jobs', parse: String }

describe('the queue in memory', () => {
  it('names the queue of a group and a stage', () => {
    expect(stageQueueName(STAGE.Writing)).toBe(`${DEFAULT_RUNNER_GROUP}.writing`)
  })

  it('delivers each id once, and what a handler sends meanwhile', async () => {
    const queue = new InMemoryJobQueue()
    const seen: string[] = []
    await queue.consume(jobs, async ({ payload }) => {
      seen.push(payload)
      if (payload === 'first') await queue.send(jobs, 'second', { id: '2' })
    })

    await queue.send(jobs, 'first', { id: '1' })
    await queue.send(jobs, 'again', { id: '1' })
    await queue.runPending()

    expect(seen).toEqual(['first', 'second'])
  })

  it('tries a passing failure as often as asked, and keeps what fails among the dead letters', async () => {
    const queue = new InMemoryJobQueue()
    const attempts: number[] = []
    await queue.consume(jobs, ({ payload, attempt }) => {
      attempts.push(attempt)
      // A library may throw something that is not an Error
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return Promise.reject(payload === 'passing' ? new PassingFailure('busy') : 'refused')
    })

    await queue.send(jobs, 'passing', { id: '1', retry: { attempts: 3, backoffMs: 1 } })
    await queue.send(jobs, 'lasting', { id: '2', retry: { attempts: 3, backoffMs: 1 } })
    await queue.runPending()

    expect(attempts).toEqual([1, 2, 3, 1])
    expect(await queue.deadLetters(jobs)).toEqual([
      { id: '2', payload: 'lasting', reason: 'refused', failedAt: expect.any(Date) as Date },
      { id: '1', payload: 'passing', reason: 'busy', failedAt: expect.any(Date) as Date }
    ])
  })

  it("runs a job in its sender's context, and is always reachable", async () => {
    const queue = new InMemoryJobQueue()
    const ids: (string | undefined)[] = []
    await queue.consume(jobs, () => {
      ids.push(currentContext().correlationId)
      return Promise.resolve()
    })

    await runInContext({ correlationId: 'request-1' }, () => queue.send(jobs, 'a', { id: '1' }))
    await queue.send(jobs, 'b', { id: '2' })
    await queue.runPending()

    expect(ids).toEqual(['request-1', '2'])
    expect(await queue.isReachable()).toBe(true)
  })

  it('keeps the ids of the repeated jobs, and forgets everything when closed', async () => {
    const queue = new InMemoryJobQueue()

    await queue.schedule(jobs, 'a')
    await queue.schedule(jobs, 'b')
    await queue.unschedule(jobs, 'a')
    expect(await queue.scheduleIds(jobs)).toEqual(['b'])
    await queue.close()

    expect(await queue.scheduleIds(jobs)).toEqual([])
  })
})
