import { AT_STOP, stopSignal, throwIfStopping, type Delivery, type QueueDefinition } from '@quaerentor/kernel'
import { Queue } from 'bullmq'
import { Redis } from 'ioredis'
import { BullMqJobQueue } from '../../src/queue/index.js'

// A stop of the process (I-249) against a real Redis: a job at work goes back to the queue at once, is taken up by the next worker in seconds, and is
// no stall and no try. The queues of two processes are two instances on one prefix.

interface Message {
  readonly text: string
}

const parse = (value: unknown): Message => {
  if (typeof value !== 'object' || value === null || !('text' in value) || typeof value.text !== 'string') {
    throw new Error('not a message')
  }
  return { text: value.text }
}
const definition = (name: string): QueueDefinition<Message> => ({ name, parse })

/** A handler that holds its job until the test lets it go, and says when a job came to it. */
function holding(): {
  handle: (delivery: Delivery<Message>) => Promise<void>
  came: () => Promise<void>
  release: () => void
  readonly seen: string[]
} {
  const seen: string[] = []
  let release = (): void => undefined
  const gate = new Promise<void>((resolve) => (release = resolve))
  const arrivals: (() => void)[] = []
  return {
    handle: async ({ payload }) => {
      seen.push(payload.text)
      for (const arrived of arrivals.splice(0)) arrived()
      await gate
    },
    came: async () => {
      while (seen.length === 0) await new Promise<void>((resolve) => arrivals.push(resolve))
    },
    release,
    seen
  }
}

async function eventually<Value>(
  read: () => Promise<Value>,
  done: (value: Value) => boolean,
  ms = 8000
): Promise<Value> {
  const until = Date.now() + ms
  for (;;) {
    const value = await read()
    if (done(value)) return value
    if (Date.now() > until) throw new Error(`did not get there in ${String(ms)} ms`)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

describe('the stop of a queue on Redis', () => {
  const url = process.env['TEST_REDIS_URL'] ?? ''
  const queues: BullMqJobQueue[] = []
  let prefix = ''
  let number = 0

  /** A process of its own on the prefix of the test: it gives the jobs at work `waitMs` to end by themselves at a stop. */
  const process_ = (waitMs = 100): BullMqJobQueue => {
    const queue = new BullMqJobQueue(url, prefix, waitMs)
    queues.push(queue)
    return queue
  }

  /** What Redis holds of a job: its state, how often it stalled (`stc`) and how many tries it made (`atm`). */
  async function recordOf(name: string, id: string): Promise<{ state: string; stalled: number; tries: number }> {
    const redis = new Redis(url, { maxRetriesPerRequest: null })
    const reader = new Queue(name, { connection: redis, prefix })
    try {
      const job = await reader.getJob(id)
      const fields = await redis.hgetall(`${prefix}:${name}:${id}`)
      return {
        state: (await job?.getState()) ?? 'gone',
        stalled: Number(fields['stc'] ?? 0),
        tries: Number(fields['atm'] ?? 0)
      }
    } finally {
      await reader.close()
      redis.disconnect()
    }
  }

  beforeEach(() => {
    number += 1
    prefix = `stop-${process.env['JEST_WORKER_ID'] ?? '1'}-${String(number)}`
  })

  afterEach(async () => {
    await Promise.all(queues.splice(0).map((queue) => queue.close()))
  })

  it('gives a job at work back to the queue at a stop, and the next process takes it up in seconds, with no stall and no try counted', async () => {
    const jobs = definition('given-back')
    const first = process_()
    const hanging = holding()
    await first.consume(jobs, hanging.handle)
    await first.send(jobs, { text: 'search' }, { id: 'job-1', retry: { attempts: 3, backoffMs: 1 } })
    await hanging.came()

    const stopped = await first.stop()

    expect(stopped).toEqual({ givenBack: 1, held: 0 })
    expect(await recordOf('given-back', 'job-1')).toMatchObject({ state: 'waiting', stalled: 0 })
    const second = process_()
    const taken: Delivery<Message>[] = []
    const began = Date.now()
    await second.consume(jobs, (delivery) => {
      taken.push(delivery)
      return Promise.resolve()
    })
    await eventually(
      () => recordOf('given-back', 'job-1'),
      ({ state }) => state === 'completed'
    )
    expect(Date.now() - began).toBeLessThan(3000)
    // The start again is the first try for the handler: a stop is not a failure
    expect(taken.map(({ payload, attempt }) => [payload.text, attempt])).toEqual([['search', 1]])
    expect((await recordOf('given-back', 'job-1')).stalled).toBe(0)
    hanging.release()
  })

  it('takes no new job once it stops, and leaves the waiting ones to the next process', async () => {
    const jobs = definition('no-new')
    const first = process_()
    const hanging = holding()
    await first.consume(jobs, hanging.handle)
    await first.send(jobs, { text: 'at work' }, { id: 'job-1' })
    await hanging.came()
    await first.send(jobs, { text: 'waits' }, { id: 'job-2' })

    await first.stop()
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(hanging.seen).toEqual(['at work'])
    expect((await recordOf('no-new', 'job-2')).state).toBe('waiting')
    hanging.release()
  })

  it('does not give back a job that ends by itself within the wait, nor one that ends in a failure', async () => {
    const jobs = definition('ends')
    const first = process_(2000)
    const gates = new Map<string, () => void>()
    await first.consume(
      jobs,
      ({ payload }) =>
        new Promise<void>((resolve, reject) => {
          gates.set(
            payload.text,
            payload.text === 'fails'
              ? () => {
                  reject(new Error('the key was refused'))
                }
              : resolve
          )
        }),
      { concurrency: 2 }
    )
    await first.send(jobs, { text: 'finishes' }, { id: 'job-1' })
    await first.send(jobs, { text: 'fails' }, { id: 'job-2' })
    await eventually(
      () => Promise.resolve(gates.size),
      (size) => size === 2
    )

    const stopped = first.stop()
    gates.get('finishes')?.()
    gates.get('fails')?.()

    expect(await stopped).toEqual({ givenBack: 0, held: 0 })
    expect((await recordOf('ends', 'job-1')).state).toBe('completed')
    expect((await recordOf('ends', 'job-2')).state).toBe('failed')
  })

  it('gives a job back at once when its handler ends at a stop, without waiting for the end of the wait', async () => {
    const jobs = definition('cooperates')
    const first = process_(5000)
    let reached = (): void => undefined
    const arrived = new Promise<void>((resolve) => (reached = resolve))
    await first.consume(jobs, async () => {
      reached()
      // A handler that looks for the stop between the steps of its work
      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, 20))
        throwIfStopping()
      }
    })
    await first.send(jobs, { text: 'steps' }, { id: 'job-1' })
    await arrived

    const began = Date.now()
    const stopped = await first.stop()

    expect(Date.now() - began).toBeLessThan(2000)
    expect(stopped).toEqual({ givenBack: 1, held: 0 })
    expect((await recordOf('cooperates', 'job-1')).state).toBe('waiting')
  })

  it('lets a job go on to the second process and the third: two stops one after the other end with the job done', async () => {
    const jobs = definition('twice')
    const processes = [process_(), process_()]
    const hangs = processes.map(() => holding())
    for (const [index, queue] of processes.entries())
      await queue.consume(jobs, hangs[index]?.handle ?? (() => Promise.resolve()))
    await processes[0]?.send(jobs, { text: 'run' }, { id: 'job-1' })
    await hangs[0]?.came()

    await processes[0]?.stop()
    await hangs[1]?.came()
    await processes[1]?.stop()
    const third = process_()
    await third.consume(jobs, () => Promise.resolve())

    const done = await eventually(
      () => recordOf('twice', 'job-1'),
      ({ state }) => state === 'completed' || state === 'failed'
    )
    expect(done).toMatchObject({ state: 'completed', stalled: 0 })
    for (const hang of hangs) hang.release()
  })

  it('leaves the job that the late end of a handler would have finished to the process that took it up', async () => {
    const jobs = definition('late')
    const first = process_()
    const hanging = holding()
    await first.consume(jobs, hanging.handle)
    await first.send(jobs, { text: 'once' }, { id: 'job-1' })
    await hanging.came()
    await first.stop()
    const second = process_()
    const taken: string[] = []
    let finish = (): void => undefined
    const slow = new Promise<void>((resolve) => (finish = resolve))
    await second.consume(jobs, async ({ payload }) => {
      taken.push(payload.text)
      await slow
    })
    await eventually(
      () => Promise.resolve(taken.length),
      (count) => count === 1
    )

    // The handler of the first process ends now, as one that the process had not left yet would
    hanging.release()
    await new Promise((resolve) => setTimeout(resolve, 200))

    expect((await recordOf('late', 'job-1')).state).toBe('active')
    finish()
    await eventually(
      () => recordOf('late', 'job-1'),
      ({ state }) => state === 'completed'
    )
    expect(taken).toEqual(['once'])
  })

  it('holds a job whose queue holds its jobs at a stop, which the queue then takes as stalled and not as given back', async () => {
    const jobs = definition('held')
    const first = process_()
    const hanging = holding()
    await first.consume(jobs, hanging.handle, { atStop: AT_STOP.Hold })
    await first.send(jobs, { text: 'publishing' }, { id: 'job-1' })
    await hanging.came()

    const stopped = await first.stop()
    const second = process_()
    const taken: string[] = []
    await second.consume(jobs, ({ payload }) => {
      taken.push(payload.text)
      return Promise.resolve()
    })
    await new Promise((resolve) => setTimeout(resolve, 1000))

    expect(stopped).toEqual({ givenBack: 0, held: 1 })
    expect((await recordOf('held', 'job-1')).state).toBe('active')
    expect(taken).toEqual([])
    hanging.release()
  })

  it('ends its stop within a bounded time though a handler never ends and gives it its signal', async () => {
    const jobs = definition('never')
    const first = process_(300)
    let signal: AbortSignal | undefined
    let reached = (): void => undefined
    const arrived = new Promise<void>((resolve) => (reached = resolve))
    await first.consume(jobs, () => {
      signal = stopSignal()
      reached()
      return new Promise<void>(() => undefined)
    })
    await first.send(jobs, { text: 'hangs' }, { id: 'job-1' })
    await arrived
    expect(signal?.aborted).toBe(false)

    const began = Date.now()
    await first.close()

    expect(Date.now() - began).toBeLessThan(3000)
    expect(signal?.aborted).toBe(true)
  })

  it('leaves no job taken on the way out when the process ends at once after the stop, though the workers have free slots', async () => {
    const jobs = definition('free-slots')
    for (let round = 0; round < 8; round += 1) {
      const name = `${jobs.name}-${String(round)}`
      const queueName = definition(name)
      const first = process_()
      const hanging = holding()
      // A worker with more slots than jobs keeps a wait for a job open, which the job given back wakes
      await first.consume(queueName, hanging.handle, { concurrency: 4 })
      await first.send(queueName, { text: 'search' }, { id: 'job-1' })
      await hanging.came()

      const stopped = await first.stop()
      // The end of the process, at once: what a worker has taken on its way out is held by a lock that nobody renews
      await first.disconnect()

      expect(stopped).toEqual({ givenBack: 1, held: 0 })
      expect(await recordOf(name, 'job-1')).toMatchObject({ state: 'waiting', stalled: 0 })
      hanging.release()
    }
  })
})
