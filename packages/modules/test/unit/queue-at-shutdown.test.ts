import { jest } from '@jest/globals'
import type { JobQueue, Logger } from '@quaerentor/kernel'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { QueueAtShutdown } from '../../src/nest/index.js'

/** A logger that keeps the fields and the message of each info line. */
const logger = (): { log: Logger; lines: [Record<string, unknown>, string][] } => {
  const lines: [Record<string, unknown>, string][] = []
  const quiet = (): void => undefined
  return {
    log: {
      debug: quiet,
      info: (fields, message) => {
        lines.push([fields, message])
      },
      warn: quiet,
      error: quiet
    },
    lines
  }
}

describe('the stop of the queue when the app closes (I-249)', () => {
  it('stops the queue and says how many jobs it gave back and how many it held', async () => {
    const { log, lines } = logger()
    const stop = jest.fn(() => Promise.resolve({ givenBack: 2, held: 1 }))
    const queue = { stop } as unknown as JobQueue

    await new QueueAtShutdown(queue, log).beforeApplicationShutdown()

    expect(stop).toHaveBeenCalledTimes(1)
    expect(lines).toEqual([[{ givenBack: 2, held: 1 }, 'the queue was stopped with jobs at work']])
  })

  it('says nothing of a stop with no job at work', async () => {
    const { log, lines } = logger()

    await new QueueAtShutdown(new InMemoryJobQueue(), log).beforeApplicationShutdown()

    expect(lines).toEqual([])
  })
})
