import { randomUUID } from 'node:crypto'
import { stageQueue } from '@quaerentor/contracts'
import { DEFAULT_RUNNER_GROUP, readEnvironment, STAGE } from '@quaerentor/kernel'
import { BullMqJobQueue } from '@quaerentor/modules/queue'
import { environmentSchema, stageConcurrencyOf } from '../../src/environment.js'

// 28.2: a run that waits for a source that refused it holds its place of the search stage, and the run of a bot that does not use that source must
// not stand behind it. The queue is the real one, with the number of jobs at once that the runner has unless it is told otherwise. Needs Docker.

/** Waits until `check` holds, asking every 20 ms, for at most 10 s. */
async function eventually(check: () => boolean): Promise<void> {
  for (let tries = 0; tries < 500; tries += 1) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('the queue did not get there in time')
}

describe('the search stage of a runner that has runs waiting for a paused source', () => {
  let queue: BullMqJobQueue

  beforeEach(() => {
    queue = new BullMqJobQueue(process.env['TEST_REDIS_URL'] ?? '', `waits-${randomUUID()}`)
  })

  afterEach(async () => {
    await queue.close()
  })

  it('takes the run of another source while five wait, and the five go on when their source answers again', async () => {
    const concurrency = stageConcurrencyOf(
      readEnvironment(environmentSchema, { DATABASE_URL: 'postgresql://a:b@c/d', REDIS_URL: 'redis://c' })
    )[STAGE.Search]
    const search = stageQueue(STAGE.Search, DEFAULT_RUNNER_GROUP)
    const waiting: readonly string[] = Array.from({ length: 5 }, () => randomUUID())
    const other = randomUUID()
    let paused = true
    const started: string[] = []
    const finished: string[] = []
    await queue.consume(
      search,
      async ({ payload }) => {
        started.push(payload.runId)
        // A run of the paused source waits for its pause; a run of any other source does not
        while (waiting.includes(payload.runId) && paused) await new Promise((resolve) => setTimeout(resolve, 20))
        finished.push(payload.runId)
      },
      { concurrency }
    )

    for (const runId of waiting) await queue.send(search, { runId }, { id: `${runId}-1` })
    await eventually(() => started.length === 5)
    await queue.send(search, { runId: other }, { id: `${other}-1` })

    await eventually(() => finished.includes(other))
    expect(finished).toEqual([other])

    paused = false
    await eventually(() => finished.length === 6)
  })
})
