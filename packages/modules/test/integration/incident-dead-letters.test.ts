import { type DeadLetterSeen, OWN_FAULT, PassingFailure, type QueueDefinition } from '@quaerentor/kernel'
import { BullMqJobQueue } from '../../src/queue/index.js'

const jobs = (name: string): QueueDefinition<unknown> => ({ name, parse: (value) => value })

async function eventually<Value>(read: () => Promise<Value>, done: (value: Value) => boolean): Promise<Value> {
  for (;;) {
    const value = await read()
    if (done(value)) return value
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

describe('the dead letters of the queue on Redis, as the incidents watch them (task 18.3)', () => {
  let queue: BullMqJobQueue
  let seen: DeadLetterSeen[]
  let number = 0

  beforeEach(() => {
    number += 1
    queue = new BullMqJobQueue(
      process.env['TEST_REDIS_URL'] ?? '',
      `incident-${process.env['JEST_WORKER_ID'] ?? '1'}-${String(number)}`
    )
    seen = []
    queue.watchDeadLetters((letter) => seen.push(letter))
  })

  afterEach(async () => {
    await queue.close()
  })

  it('tells of a passing failure once, after its last try, and not of the tries before', async () => {
    const failing = jobs('passing')
    let tries = 0
    await queue.consume(failing, () => {
      tries += 1
      return Promise.reject(new PassingFailure('overloaded'))
    })

    await queue.send(failing, {}, { id: 'job-1', retry: { attempts: 3, backoffMs: 20 } })
    await eventually(
      () => queue.deadLetters(failing),
      (letters) => letters.length === 1
    )

    expect(tries).toBe(3)
    expect(seen).toEqual([{ queue: 'passing', kind: 'PassingFailure', at: expect.any(Date) as Date }])
  })

  it('tells of a failure that is tried no more at once, by the class of its own error', async () => {
    const failing = jobs('lasting')
    await queue.consume(failing, () => Promise.reject(new TypeError('x is undefined')))

    await queue.send(failing, {}, { id: 'job-1', retry: { attempts: 3, backoffMs: 20 } })
    await eventually(
      () => queue.deadLetters(failing),
      (letters) => letters.length === 1
    )

    expect(seen).toEqual([{ queue: 'lasting', kind: 'TypeError', at: expect.any(Date) as Date }])
  })

  it('tells of nothing when a later try succeeds, and a watcher that throws fails nothing of the queue', async () => {
    queue.watchDeadLetters(() => {
      throw new Error('the watcher broke')
    })
    const flaky = jobs('flaky')
    let tries = 0
    await queue.consume(flaky, () => {
      tries += 1
      return tries === 1 ? Promise.reject(new PassingFailure('once')) : Promise.resolve()
    })
    const lasting = jobs('lasting-too')
    await queue.consume(lasting, () => Promise.reject(new TypeError('x')))

    await queue.send(flaky, {}, { id: 'job-1', retry: { attempts: 3, backoffMs: 20 } })
    await queue.send(lasting, {}, { id: 'job-2' })
    await eventually(
      () => queue.deadLetters(lasting),
      (letters) => letters.length === 1
    )
    await eventually(
      () => Promise.resolve(tries),
      (count) => count === 2
    )

    await expect(queue.deadLetters(flaky)).resolves.toEqual([])
  })

  it('gives the incident Sentry’s event of a dead letter, reported once, and reports nothing that the user’s own setup caused', async () => {
    const reported: unknown[] = []
    const sentry = new BullMqJobQueue(
      process.env['TEST_REDIS_URL'] ?? '',
      `incident-sentry-${String(number)}`,
      undefined,
      {
        report: (error) => {
          reported.push(error)
          return 'fedcba9876543210fedcba9876543210'
        },
        flush: () => Promise.resolve()
      }
    )
    const letters: DeadLetterSeen[] = []
    sentry.watchDeadLetters((letter) => letters.push(letter))
    const failing = jobs('with-sentry')
    await sentry.consume(failing, (delivery) =>
      Promise.reject(
        (delivery.payload as { own: boolean }).own
          ? Object.assign(new Error('the channel refused the bot'), { fault: OWN_FAULT.ChannelRefused })
          : new TypeError('x')
      )
    )

    await sentry.send(failing, { own: true }, { id: 'own' })
    await sentry.send(failing, { own: false }, { id: 'code' })
    await eventually(
      () => sentry.deadLetters(failing),
      (dead) => dead.length === 2
    )
    await sentry.close()

    expect(reported).toHaveLength(1)
    expect(letters).toEqual([
      {
        queue: 'with-sentry',
        kind: 'TypeError',
        at: expect.any(Date) as Date,
        event: 'fedcba9876543210fedcba9876543210'
      }
    ])
  })
})
