import { jest } from '@jest/globals'
import {
  currentContext,
  LOG_LEVEL,
  PassingFailure,
  REPORT_PLACE,
  runInContext,
  stageQueueName,
  STAGE,
  type Delivery,
  type ErrorReporter,
  type QueueDefinition
} from '@quaerentor/kernel'
import { createLogger } from '../../src/logging/index.js'
import { waitBeforeRetry } from '../../src/queue/bullmq-job-queue.js'
import { BullMqJobQueue } from '../../src/queue/index.js'

interface Message {
  readonly text: string
}

function parse(value: unknown): Message {
  if (typeof value !== 'object' || value === null || !('text' in value) || typeof value.text !== 'string') {
    throw new Error('not a message')
  }
  return { text: value.text }
}

const definition = (name: string): QueueDefinition<Message> => ({ name, parse })

/** Collects the deliveries of a queue and waits for a number of them. */
function inbox(): {
  take: (delivery: Delivery<Message>) => void
  next: (count: number) => Promise<Delivery<Message>[]>
} {
  const taken: Delivery<Message>[] = []
  const waiting: (() => void)[] = []
  return {
    take: (delivery) => {
      taken.push(delivery)
      waiting.splice(0).forEach((wake) => {
        wake()
      })
    },
    next: async (count) => {
      while (taken.length < count) await new Promise<void>((resolve) => waiting.push(resolve))
      return taken
    }
  }
}

async function eventually<Value>(read: () => Promise<Value>, done: (value: Value) => boolean): Promise<Value> {
  for (;;) {
    const value = await read()
    if (done(value)) return value
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

describe('the queue on Redis', () => {
  let queue: BullMqJobQueue
  let number = 0

  beforeEach(() => {
    number += 1
    const prefix = `test-${process.env['JEST_WORKER_ID'] ?? '1'}-${String(number)}`
    queue = new BullMqJobQueue(process.env['TEST_REDIS_URL'] ?? '', prefix)
  })

  afterEach(async () => {
    await queue.close()
  })

  it('delivers a job once though it is sent twice', async () => {
    const jobs = definition('once')
    const received = inbox()

    await queue.send(jobs, { text: 'first' }, { id: 'job-1' })
    await queue.send(jobs, { text: 'again' }, { id: 'job-1' })
    await queue.send(jobs, { text: 'other' }, { id: 'job-2' })
    await queue.consume(jobs, (delivery) => {
      received.take(delivery)
      return Promise.resolve()
    })
    const deliveries = await received.next(2)

    expect(deliveries.map((delivery) => delivery.payload.text)).toEqual(['first', 'other'])
  })

  it('tries a passing failure again, waiting longer each time, and then keeps it among the dead letters', async () => {
    const jobs = definition('failing')
    const times: number[] = []
    await queue.consume(jobs, ({ attempt }) => {
      times.push(Date.now())
      return Promise.reject(new PassingFailure(`overloaded on try ${String(attempt)}`))
    })

    await queue.send(jobs, { text: 'fails' }, { id: 'job-1', retry: { attempts: 3, backoffMs: 200 } })
    const dead = await eventually(
      () => queue.deadLetters(jobs),
      (letters) => letters.length === 1
    )

    expect(dead).toEqual([
      { id: 'job-1', payload: { text: 'fails' }, reason: 'overloaded on try 3', failedAt: expect.any(Date) as Date }
    ])
    const [first = 0, second = 0, third = 0] = times
    expect(second - first).toBeGreaterThanOrEqual(190)
    expect(third - second).toBeGreaterThanOrEqual(390)
  })

  it('doubles the wait for each try made, and waits nothing without a base', () => {
    const job = { opts: { backoff: { type: 'custom', delay: 100 } } } as unknown as Parameters<
      typeof waitBeforeRetry
    >[3]

    expect(waitBeforeRetry(3, undefined, undefined, job)).toBe(400)
    expect(waitBeforeRetry(1)).toBe(0)
    expect(waitBeforeRetry(1, undefined, undefined, { opts: {} } as Parameters<typeof waitBeforeRetry>[3])).toBe(0)
    expect(
      waitBeforeRetry(1, undefined, undefined, { opts: { backoff: {} } } as Parameters<typeof waitBeforeRetry>[3])
    ).toBe(0)
  })

  it('waits as long as the other side asked', async () => {
    const jobs = definition('limited')
    const times: number[] = []
    const received = inbox()
    await queue.consume(jobs, (delivery) => {
      times.push(Date.now())
      received.take(delivery)
      return delivery.attempt === 1 ? Promise.reject(new PassingFailure('too many requests', 300)) : Promise.resolve()
    })

    await queue.send(jobs, { text: 'slow' }, { id: 'job-1', retry: { attempts: 2, backoffMs: 1 } })
    await received.next(2)

    const [first = 0, second = 0] = times
    expect(second - first).toBeGreaterThanOrEqual(290)
  })

  it('sends a lasting failure, and a payload that fails its check, to the dead letters at once', async () => {
    const jobs = definition('lasting')
    let handled = 0
    await queue.consume(jobs, () => {
      handled += 1
      // A library may throw something that is not an Error
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return Promise.reject(handled === 1 ? new Error('the key was refused') : 'no reason')
    })

    await queue.send(jobs, { text: 'refused' }, { id: 'job-1', retry: { attempts: 3, backoffMs: 1 } })
    await queue.send(jobs, { text: 'thrown' }, { id: 'job-2' })
    await queue.send(jobs, { wrong: true } as unknown as Message, { id: 'job-3' })
    const dead = await eventually(
      () => queue.deadLetters(jobs),
      (letters) => letters.length === 3
    )

    expect(dead.map((letter) => [letter.id, letter.reason]).sort()).toEqual([
      ['job-1', 'the key was refused'],
      ['job-2', 'no reason'],
      ['job-3', 'not a message']
    ])
  })

  it('reports a lasting failure with the correlation id of its work, and a passing one not', async () => {
    const reports: { error: unknown; place: string; correlationId: string | undefined }[] = []
    const reporter: ErrorReporter = {
      report: (error, place) => {
        reports.push({ error, place, correlationId: currentContext().correlationId })
        return null
      },
      flush: () => Promise.resolve()
    }
    const reported = new BullMqJobQueue(
      process.env['TEST_REDIS_URL'] ?? '',
      `test-reported-${String(number)}`,
      undefined,
      reporter
    )
    const jobs = definition('reported')
    await reported.consume(jobs, ({ payload }) =>
      Promise.reject(payload.text === 'passing' ? new PassingFailure('overloaded') : new Error('the code failed'))
    )

    await runInContext({ correlationId: 'req-7' }, () => reported.send(jobs, { text: 'lasting' }, { id: 'job-1' }))
    await reported.send(jobs, { text: 'passing' }, { id: 'job-2' })
    await eventually(
      () => reported.deadLetters(jobs),
      (letters) => letters.length === 2
    )
    await reported.close()

    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({ place: REPORT_PLACE.Job, correlationId: 'req-7' })
    expect((reports[0]?.error as Error).message).toBe('the code failed')
  })

  it('keeps one repeated job per id, which can be changed, run and removed', async () => {
    const jobs = definition('scheduled')
    const received = inbox()

    await queue.schedule(jobs, 'bot-1', { cron: '0 9 * * *', timeZone: 'Europe/Kyiv' }, { text: 'daily' })
    await queue.schedule(
      jobs,
      'bot-1',
      { cron: '* * * * * *', timeZone: 'Europe/Kyiv' },
      { text: 'each second' },
      { attempts: 1, backoffMs: 1 }
    )
    await queue.schedule(jobs, 'bot-2', { cron: '0 9 * * *', timeZone: 'Europe/Kyiv' }, { text: 'other' })

    expect((await queue.scheduleIds(jobs)).sort()).toEqual(['bot-1', 'bot-2'])
    await queue.consume(jobs, (delivery) => {
      received.take(delivery)
      return Promise.resolve()
    })
    expect((await received.next(1))[0]?.payload).toEqual({ text: 'each second' })

    await queue.unschedule(jobs, 'bot-1')
    expect(await queue.scheduleIds(jobs)).toEqual(['bot-2'])
  })

  it('delivers a delayed job no sooner than its time', async () => {
    const jobs = definition('delayed')
    const received = inbox()
    const sent = Date.now()
    await queue.consume(
      jobs,
      (delivery) => {
        received.take(delivery)
        return Promise.resolve()
      },
      { concurrency: 2 }
    )

    await queue.send(jobs, { text: 'later' }, { id: 'job-1', delayMs: 200 })
    await received.next(1)

    expect(Date.now() - sent).toBeGreaterThanOrEqual(190)
  })

  it("carries the sender's correlation id into the lines the handler logs", async () => {
    const jobs = definition('correlated')
    const lines: string[] = []
    const logger = createLogger({
      service: 'runner',
      level: LOG_LEVEL.Info,
      destination: { write: (line) => lines.push(line) }
    })
    const received = inbox()
    await queue.consume(jobs, (delivery) => {
      logger.info({}, 'handled')
      received.take(delivery)
      return Promise.resolve()
    })

    await runInContext({ correlationId: 'request-1' }, () => queue.send(jobs, { text: 'a' }, { id: 'job-1' }))
    await queue.send(jobs, { text: 'b' }, { id: 'job-2' })
    await received.next(2)

    expect(lines.map((line) => (JSON.parse(line) as { correlationId: string }).correlationId)).toEqual([
      'request-1',
      'job-2'
    ])
  })

  it('tells whether its server answers', async () => {
    const jobs = definition('reachable')
    await queue.send(jobs, { text: 'connect' }, { id: 'job-1' })

    expect(await queue.isReachable()).toBe(true)

    const ping = jest.spyOn(queue['connection'], 'ping').mockRejectedValueOnce(new Error('timeout'))
    expect(await queue.isReachable()).toBe(false)
    ping.mockRestore()

    const elsewhere = new BullMqJobQueue('redis://127.0.0.1:1')
    expect(await elsewhere.isReachable()).toBe(false)
    await elsewhere.disconnect()
  })

  it("leaves another group's queue alone", async () => {
    const mine = definition(stageQueueName(STAGE.Search, 'first'))
    const theirs = definition(stageQueueName(STAGE.Search, 'second'))
    const received = inbox()

    await queue.send(theirs, { text: 'theirs' }, { id: 'job-1' })
    await queue.consume(mine, (delivery) => {
      received.take(delivery)
      return Promise.resolve()
    })
    await queue.send(mine, { text: 'mine' }, { id: 'job-2' })

    expect((await received.next(1)).map((delivery) => delivery.payload.text)).toEqual(['mine'])
    expect(await queue.deadLetters(theirs)).toEqual([])
  })

  it('counts the jobs and workers of a queue, and puts a dead letter back or drops it', async () => {
    const jobs = definition('dead')
    let failing = true
    const taken: string[] = []
    expect(await queue.counts(jobs)).toEqual({ waiting: 0, active: 0, delayed: 0, failed: 0, consumers: 0 })
    await queue.send(jobs, { text: 'later' }, { id: 'later', delayMs: 60_000 })
    await queue.consume(jobs, ({ id }) => {
      taken.push(id)
      return failing ? Promise.reject(new Error('broken')) : Promise.resolve()
    })
    await queue.send(jobs, { text: 'one' }, { id: 'one' })
    await queue.send(jobs, { text: 'two' }, { id: 'two' })
    const dead = await eventually(
      () => queue.deadLetters(jobs),
      (letters) => letters.length === 2
    )

    expect(dead[0]?.failedAt).toBeInstanceOf(Date)
    expect(await queue.deadLetters(jobs, 1)).toHaveLength(1)
    expect(await queue.counts(jobs)).toMatchObject({ waiting: 0, delayed: 1, failed: 2, consumers: 1 })
    failing = false
    expect(await queue.retryDeadLetter(jobs, 'one')).toBe(true)
    await eventually(
      () => Promise.resolve(taken.length),
      (count) => count === 3
    )
    expect(await queue.dropDeadLetter(jobs, 'two')).toBe(true)
    expect(await queue.deadLetters(jobs)).toEqual([])
    // A job that is not a dead letter, or that there is none of, is left as it is
    for (const id of ['later', 'none']) {
      expect(await queue.retryDeadLetter(jobs, id)).toBe(false)
      expect(await queue.dropDeadLetter(jobs, id)).toBe(false)
    }
    expect((await queue.counts(jobs)).delayed).toBe(1)
  })

  it('holds a job that waits, works or is delayed, and not one that is done or a dead letter', async () => {
    const jobs = definition('held')
    let release = (): void => undefined
    const working = new Promise<void>((resolve) => (release = resolve))
    await queue.send(jobs, { text: 'later' }, { id: 'later', delayMs: 60_000 })
    await queue.send(jobs, { text: 'slow' }, { id: 'slow' })
    await queue.send(jobs, { text: 'waits' }, { id: 'waits' })
    expect([await queue.holds(jobs, 'later'), await queue.holds(jobs, 'waits')]).toEqual([true, true])
    await queue.consume(jobs, async ({ id }) => {
      if (id === 'slow') await working
      else throw new Error('broken')
    })
    await eventually(
      () => queue.counts(jobs),
      (counts) => counts.active === 1
    )
    expect(await queue.holds(jobs, 'slow')).toBe(true)
    release()
    await eventually(
      () => queue.deadLetters(jobs),
      (letters) => letters.length === 1
    )

    for (const id of ['slow', 'waits', 'none']) expect(await queue.holds(jobs, id)).toBe(false)
  })

  it('tells the bytes its server holds, and no limit where the server has none', async () => {
    const { used, limit } = await queue.memory()

    expect(used).toBeGreaterThan(0)
    expect(limit).toBeNull()
  })
})
