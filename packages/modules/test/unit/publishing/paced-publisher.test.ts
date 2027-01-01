import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from '@jest/globals'
import {
  MessageNotSent,
  type NetworkPublisher,
  SEND_FAILURE
} from '../../../src/publishing/application/network-publisher.js'
import {
  BOT_GAP_MS,
  GROUP_MESSAGES,
  GROUP_WINDOW_MS,
  MESSAGE_GAP_MS,
  PacedPublisher,
  type Pause,
  STOP_ANSWER_MS
} from '../../../src/publishing/application/paced-publisher.js'
import { runUntilStop, StopRequested } from '@quaerentor/kernel'
import { sleepFor } from '../../../src/publishing/application/paced-publisher.js'
import { MESSAGE_KIND, type DeliveryMessage } from '../../../src/publishing/domain/delivery.js'
import { TelegramPublisher } from '../../../src/publishing/index.js'

const TOKEN = '555:secret'
const START = Date.parse('2026-12-21T09:00:00Z')

const text = (body: string): DeliveryMessage => ({ kind: MESSAGE_KIND.Text, body })

/** A clock that only the waits move, so that the pace is read from it. */
function time(): { clock: { now: () => Date }; pause: Pause; waits: number[] } {
  let now = START
  const waits: number[] = []
  return {
    clock: { now: () => new Date(now) },
    pause: (ms) => {
      waits.push(ms)
      now += ms
      return Promise.resolve()
    },
    waits
  }
}

/** A stub of Telegram that refuses what `refusals` names, by the number of the request, and records what it took. */
async function telegram(
  refusals: Readonly<Record<number, number>>
): Promise<{ server: Server; url: string; taken: string[] }> {
  const taken: string[] = []
  let requests = 0
  const server = createServer((request, response) => {
    let body = ''
    request.on('data', (piece) => (body += String(piece)))
    request.on('end', () => {
      requests += 1
      const retryAfter = refusals[requests]
      if (retryAfter !== undefined) {
        response.writeHead(429).end(
          JSON.stringify({
            ok: false,
            error_code: 429,
            description: 'Too Many Requests',
            parameters: { retry_after: retryAfter }
          })
        )
        return
      }
      taken.push((JSON.parse(body) as { text: string }).text)
      response.writeHead(200).end(JSON.stringify({ ok: true, result: { message_id: taken.length } }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { server, url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`, taken }
}

/** A network that takes every message and says when. */
function recording(clock: { now: () => Date }): { network: NetworkPublisher; at: number[] } {
  const at: number[] = []
  return {
    network: {
      send: () => Promise.resolve(at.push(clock.now().getTime())),
      delete: () => Promise.resolve()
    },
    at
  }
}

const gaps = (at: readonly number[]): number[] => at.slice(1).map((time, index) => time - (at[index] ?? 0))

describe('the pace of the messages to Telegram', () => {
  let server: Server | undefined

  afterEach(async () => {
    const open = server
    if (open) await new Promise((resolve) => open.close(resolve))
    server = undefined
  })

  it('sends a message refused with a wait again after it, so that the whole post goes out in order', async () => {
    const stub = await telegram({ 2: 7 })
    server = stub.server
    const { clock, pause, waits } = time()
    const publisher = new PacedPublisher(new TelegramPublisher(stub.url), clock, pause)

    const ids = []
    for (const body of ['one', 'two', 'three']) ids.push(await publisher.send(TOKEN, '@news', text(body)))

    expect(stub.taken).toEqual(['one', 'two', 'three'])
    expect(ids).toEqual([1, 2, 3])
    expect(waits).toContain(7000)
  })

  it('gives up on a message that is refused time after time, with the wait it names', async () => {
    const stub = await telegram({ 1: 5, 2: 5, 3: 5 })
    server = stub.server
    const { clock, pause } = time()
    const publisher = new PacedPublisher(new TelegramPublisher(stub.url), clock, pause)

    await expect(publisher.send(TOKEN, '@news', text('one'))).rejects.toMatchObject({
      failure: SEND_FAILURE.Passing,
      retryAfterMs: 5000
    })
    expect(stub.taken).toEqual([])
  })

  it.each([
    ['a wait longer than a runner waits out', new MessageNotSent(SEND_FAILURE.Passing, 'later', 600_000)],
    ['a failure that names no wait', new MessageNotSent(SEND_FAILURE.Unanswered, 'no answer')],
    ['another failure', new Error('broken')]
  ])('leaves %s to the queue, sending once', async (_name, failure) => {
    const { clock, pause, waits } = time()
    let sends = 0
    const publisher = new PacedPublisher(
      { send: () => ((sends += 1), Promise.reject(failure)), delete: () => Promise.resolve() },
      clock,
      pause
    )

    await expect(publisher.send(TOKEN, '@news', text('one'))).rejects.toBe(failure)
    expect(sends).toBe(1)
    expect(waits).toEqual([])
  })

  it.each(['@news', '-1001234567890', '@forum/7'])(
    'sends a long post to %s no faster than a second apart and twenty a minute',
    async (chat) => {
      const { clock, pause } = time()
      const { network, at } = recording(clock)
      const publisher = new PacedPublisher(network, clock, pause)

      for (let message = 0; message < GROUP_MESSAGES + 3; message += 1) await publisher.send(TOKEN, chat, text('news'))

      expect(Math.min(...gaps(at))).toBeGreaterThanOrEqual(MESSAGE_GAP_MS)
      const spans = at.slice(GROUP_MESSAGES).map((time, index) => time - (at[index] ?? 0))
      expect(Math.min(...spans)).toBeGreaterThanOrEqual(GROUP_WINDOW_MS)
    }
  )

  it('spaces the messages of a private chat, which has no limit of a minute', async () => {
    const { clock, pause } = time()
    const { network, at } = recording(clock)
    const publisher = new PacedPublisher(network, clock, pause)

    for (let message = 0; message < GROUP_MESSAGES + 3; message += 1) await publisher.send(TOKEN, '42', text('news'))

    expect(new Set(gaps(at))).toEqual(new Set([MESSAGE_GAP_MS]))
  })

  it('counts each chat of each bot apart, and waits for nothing after a quiet time', async () => {
    const { clock, pause, waits } = time()
    const { network } = recording(clock)
    const publisher = new PacedPublisher(network, clock, pause)

    await publisher.send(TOKEN, '@news', text('one'))
    await publisher.send(TOKEN, '@other', text('one'))
    await publisher.send('777:other', '@news', text('one'))
    await pause(GROUP_WINDOW_MS)
    await publisher.send(TOKEN, '@news', text('two'))

    expect(waits).toEqual([BOT_GAP_MS, GROUP_WINDOW_MS])
  })

  it('takes a message down at once', async () => {
    const { clock, pause, waits } = time()
    const deleted: number[] = []
    const publisher = new PacedPublisher(
      { send: () => Promise.resolve(1), delete: (_token, _chat, id) => (deleted.push(id), Promise.resolve()) },
      clock,
      pause
    )

    await publisher.delete(TOKEN, '@news', 5)

    expect(deleted).toEqual([5])
    expect(waits).toEqual([])
  })
})

describe('the pace of one bot across chats', () => {
  it('leaves a short gap between two messages of one bot to different chats, and none between bots', async () => {
    const { clock, pause, waits } = time()
    const network: NetworkPublisher = { send: () => Promise.resolve(1), delete: () => Promise.resolve() }
    const paced = new PacedPublisher(network, clock, pause)

    await paced.send(TOKEN, '1', text('a'))
    await paced.send(TOKEN, '2', text('b'))
    await paced.send('556:other', '3', text('c'))

    expect(waits).toEqual([BOT_GAP_MS])
  })
})

describe('the stop of the process while messages are sent (I-249)', () => {
  const stopped = (): AbortController => {
    const stopping = new AbortController()
    stopping.abort()
    return stopping
  }

  it('sends no message once the process is stopping, and counts none', async () => {
    const { clock, pause, waits } = time()
    const { network, at } = recording(clock)
    const publisher = new PacedPublisher(network, clock, pause)

    await expect(runUntilStop(stopped().signal, () => publisher.send(TOKEN, '@news', text('one')))).rejects.toThrow(
      StopRequested
    )

    expect(at).toEqual([])
    expect(waits).toEqual([])
    // Outside a job nothing stops it, and the message that was not counted leaves no wait for the next
    await publisher.send(TOKEN, '@news', text('two'))
    expect(waits).toEqual([])
    expect(at).toHaveLength(1)
  })

  it('ends the wait between two messages when the process stops, and sends the second no more', async () => {
    const { clock } = time()
    const { network, at } = recording(clock)
    const waiting = new AbortController()
    // A pause that lasts until its signal aborts, as `sleepFor` does after its time
    const pause: Pause = (_ms, signal) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          reject(new Error('aborted'))
        })
      })
    const publisher = new PacedPublisher(network, clock, pause)
    await publisher.send(TOKEN, '@news', text('one'))

    const second = runUntilStop(waiting.signal, () => publisher.send(TOKEN, '@news', text('two')))
    waiting.abort()

    await expect(second).rejects.toThrow(StopRequested)
    expect(at).toHaveLength(1)
  })

  it('ends a wait that Telegram asked for when the process stops', async () => {
    const stub = await telegram({ 1: 30 })
    const { clock } = time()
    const waiting = new AbortController()
    const pause: Pause = (_ms, signal) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          reject(new Error('aborted'))
        })
      })
    const publisher = new PacedPublisher(new TelegramPublisher(stub.url), clock, pause)

    const sending = runUntilStop(waiting.signal, () => publisher.send(TOKEN, '@news', text('one')))
    await new Promise((resolve) => setTimeout(resolve, 100))
    waiting.abort()

    await expect(sending).rejects.toThrow(StopRequested)
    expect(stub.taken).toEqual([])
    await new Promise((resolve) => stub.server.close(resolve))
  })

  it('throws a failure of the wait as it is when the process is not stopping', async () => {
    const stub = await telegram({ 1: 30 })
    const { clock } = time()
    const pause: Pause = () => Promise.reject(new Error('the timer broke'))
    const publisher = new PacedPublisher(new TelegramPublisher(stub.url), clock, pause)

    await expect(
      runUntilStop(new AbortController().signal, () => publisher.send(TOKEN, '@news', text('one')))
    ).rejects.toThrow('the timer broke')

    await new Promise((resolve) => stub.server.close(resolve))
  })

  it('counts a message as unanswered when the process began to stop before it went and Telegram stays silent', async () => {
    const stopping = new AbortController()
    // The stop comes in while the message waits for its turn, past the point where a stop is looked for
    const clock = {
      now: (): Date => {
        stopping.abort()
        return new Date(START)
      }
    }
    const network: NetworkPublisher = {
      send: () => new Promise<number>(() => undefined),
      delete: () => Promise.resolve()
    }
    const publisher = new PacedPublisher(network, clock, () => Promise.resolve())
    const began = Date.now()

    await expect(
      runUntilStop(stopping.signal, () => publisher.send(TOKEN, '@news', text('one')))
    ).rejects.toMatchObject({
      failure: SEND_FAILURE.Unanswered
    })

    expect(Date.now() - began).toBeGreaterThanOrEqual(STOP_ANSWER_MS - 100)
  })

  it('has a real wait that its signal ends at once', async () => {
    const stopping = new AbortController()
    const began = Date.now()

    const waiting = sleepFor(10_000, stopping.signal)
    stopping.abort()

    await expect(waiting).rejects.toThrow()
    expect(Date.now() - began).toBeLessThan(1000)
    await expect(sleepFor(0)).resolves.toBeUndefined()
  })
})
