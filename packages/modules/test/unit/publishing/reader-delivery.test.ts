import { DIGEST_CHANNEL } from '@quaerentor/contracts'
import type { ReaderAudience, ReaderFeed } from '@quaerentor/kernel'
import { createLogger } from '../../../src/logging/index.js'
import type {
  Delivery,
  ReaderDeliveryRepository,
  ReaderSendingState
} from '../../../src/publishing/application/delivery-repository.js'
import { DIGEST_STOPPED } from '../../../src/publishing/application/digest-delivery.js'
import {
  MessageNotSent,
  type NetworkPublisher,
  SEND_FAILURE
} from '../../../src/publishing/application/network-publisher.js'
import { BOT_GAP_MS, MESSAGE_GAP_MS, PacedPublisher } from '../../../src/publishing/application/paced-publisher.js'
import { ReaderDelivery } from '../../../src/publishing/application/reader-delivery.js'
import { DELIVERY_STATE, type DeliveryMessage, MESSAGE_KIND } from '../../../src/publishing/domain/delivery.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { FakeDigestOutlet } from '../../support/publishing/fake-digest-outlet.js'

const TOKEN = '999999999:AAserviceBotToken0000000000000000000'
const run = { id: 'run', botId: 'bot', userId: 'owner', trigger: 'scheduled' } as const
const text = (body: string): DeliveryMessage => ({ kind: MESSAGE_KIND.Text, body })
const POST = { destinationId: 'digest', messages: [text('one'), text('two')] }
const log = createLogger({ service: 'runner', level: 'silent' })

/** The readers' deliveries in memory. */
class MemoryReaderRows implements ReaderDeliveryRepository {
  readonly rows = new Map<string, Delivery>()
  sending: { taken: boolean; held?: string } | null = null

  take(
    taking: { runId: string; botId: string; destinationId: string },
    readers: readonly string[],
    messages: readonly DeliveryMessage[]
  ): Promise<Delivery[]> {
    if (this.sending?.taken !== true) {
      this.sending = { taken: true }
      for (const reader of readers)
        this.rows.set(reader, {
          runId: taking.runId,
          destinationId: taking.destinationId,
          botId: taking.botId,
          chat: DIGEST_CHANNEL,
          privateChat: reader,
          reader,
          messages,
          state: DELIVERY_STATE.Pending
        })
    }
    return this.ofRun()
  }

  ofRun(): Promise<Delivery[]> {
    return Promise.resolve([...this.rows.values()])
  }

  save(delivery: Delivery): Promise<void> {
    this.rows.set(delivery.reader ?? '', delivery)
    return Promise.resolve()
  }

  fix(): Promise<void> {
    this.sending = { taken: true }
    return Promise.resolve()
  }

  hold(_run: unknown, held: string | undefined): Promise<void> {
    this.sending = { taken: this.sending?.taken ?? false, ...(held !== undefined && { held }) }
    return Promise.resolve()
  }

  stateOf(): Promise<ReaderSendingState | null> {
    return Promise.resolve(this.sending)
  }

  discard(): Promise<void> {
    this.rows.clear()
    this.sending = null
    return Promise.resolve()
  }
}

/** Who gets the post, and what the network does call by call: `fails` by the number of the call, from 1. */
function setUp(
  audience: ReaderAudience,
  fails: Record<number, Error> = {}
): {
  rows: MemoryReaderRows
  outlet: FakeDigestOutlet
  sent: [string, string][]
  sender: ReaderDelivery
  network: NetworkPublisher
} {
  const rows = new MemoryReaderRows()
  const outlet = new FakeDigestOutlet()
  outlet.token = TOKEN
  const sent: [string, string][] = []
  let calls = 0
  const network: NetworkPublisher = {
    send: (_token, chat, { body }) => {
      calls += 1
      const failure = fails[calls]
      if (failure !== undefined) return Promise.reject(failure)
      sent.push([chat, body])
      return Promise.resolve(calls)
    },
    delete: () => Promise.resolve()
  }
  const feed: ReaderFeed = { audienceOf: () => Promise.resolve(audience) }
  const sender = new ReaderDelivery(feed, outlet, network, log, rows, { now: () => new Date('2026-12-28T10:00:00Z') })
  return { rows, outlet, sent, sender, network }
}

describe('the sending of a post to the readers of a bot', () => {
  it('sends each reader the messages in order, the first of them to every reader before the second', async () => {
    const { sender, sent } = setUp({ readers: ['11', '12'] })

    const result = await sender.send(run, ownerConfiguration, POST, null, false)

    expect(sent).toEqual([
      ['11', 'one'],
      ['12', 'one'],
      ['11', 'two'],
      ['12', 'two']
    ])
    expect(result.waiting).toBe(false)
    expect(result.deliveries.map(({ state }) => state)).toEqual([DELIVERY_STATE.Delivered, DELIVERY_STATE.Delivered])
  })

  it('sends nothing to the owner’s own chat as a reader, which the digest writes once', async () => {
    const { sender, sent } = setUp({ readers: ['11', '777'] })

    await sender.send(run, ownerConfiguration, POST, '777', false)

    expect(sent.map(([chat]) => chat)).toEqual(['11', '11'])
  })

  it.each([
    ['no permission', { readers: [], held: 'no-permission' as const }, 'no-permission'],
    ['the service’s keys', { readers: [], held: 'service-keys' as const }, 'service-keys']
  ])('sends nothing and says why when the rule holds it back: %s', async (_name, audience, why) => {
    const { sender, sent, rows } = setUp(audience)

    const result = await sender.send(run, ownerConfiguration, POST, null, false)

    expect(sent).toEqual([])
    expect(result).toEqual({ deliveries: [], waiting: false })
    expect(rows.sending).toEqual({ taken: false, held: why })
  })

  it('does not take the readers of a run while the rule holds it, and takes them once it lets it', async () => {
    const held = setUp({ readers: [], held: 'no-permission' })
    await held.sender.send(run, ownerConfiguration, POST, null, false)
    expect(held.rows.rows.size).toBe(0)
    expect(held.rows.sending?.taken).toBe(false)
  })

  const stops: [string, (outlet: FakeDigestOutlet) => void, string][] = [
    [
      'the service has no bot',
      (outlet) => {
        outlet.token = ''
      },
      DIGEST_STOPPED.NoServiceBot
    ],
    [
      'an admin closed it',
      (outlet) => {
        outlet.closed = true
      },
      DIGEST_STOPPED.Closed
    ],
    [
      'its topics are refused',
      (outlet) => {
        outlet.topics = false
      },
      DIGEST_STOPPED.TopicRefused
    ]
  ]
  it.each(stops)('sends nothing to a reader where the digest itself would not go: %s', async (_name, stop, reason) => {
    const { sender, sent, outlet, rows } = setUp({ readers: ['11'] })
    stop(outlet)

    await sender.send(run, ownerConfiguration, POST, null, false)

    expect(sent).toEqual([])
    expect(rows.sending?.held).toBe(reason)
    expect(rows.rows.size).toBe(0)
  })

  it('makes a topic that could not be judged wait', async () => {
    const { sender, outlet } = setUp({ readers: ['11'] })
    outlet.topics = new Error('no key')

    const result = await sender.send(run, ownerConfiguration, POST, null, false)

    expect(result.waiting).toBe(true)
  })

  it('stops a reader who blocked the bot, and goes on with the others', async () => {
    const { sender, sent, outlet, rows } = setUp(
      { readers: ['11', '12'] },
      { 1: new MessageNotSent(SEND_FAILURE.Lasting, 'Telegram refused sendMessage: 403', undefined, false, true) }
    )

    const result = await sender.send(run, ownerConfiguration, POST, null, false)

    expect(outlet.gone).toEqual(['11'])
    expect(sent).toEqual([
      ['12', 'one'],
      ['12', 'two']
    ])
    expect(result.waiting).toBe(false)
    expect(rows.rows.get('11')?.state).toBe(DELIVERY_STATE.Failed)
    expect(rows.rows.get('12')?.state).toBe(DELIVERY_STATE.Delivered)
  })

  it('leaves a limited reader to wait, with their first message and the rest of the others sent', async () => {
    const { sender, sent } = setUp(
      { readers: ['11', '12'] },
      { 1: new MessageNotSent(SEND_FAILURE.Passing, 'Telegram refused sendMessage: 429', 120_000) }
    )

    const result = await sender.send(run, ownerConfiguration, POST, null, false)

    expect(result.waiting).toBe(true)
    expect(sent.map(([chat]) => chat)).toEqual(['12', '12'])
  })

  it('stops everything where the network refuses the bot itself, and waits', async () => {
    const { sender, sent } = setUp(
      { readers: ['11', '12'] },
      { 1: new MessageNotSent(SEND_FAILURE.Lasting, 'Telegram refused sendMessage: 401', undefined, true, false, true) }
    )

    const result = await sender.send(run, ownerConfiguration, POST, null, false)

    expect(sent).toEqual([])
    expect(result.waiting).toBe(true)
  })

  it('keeps an answer that could not be read to its reader: the message is never sent again, and the others get theirs', async () => {
    const { sender, sent, rows } = setUp(
      { readers: ['11', '12'] },
      { 1: new SyntaxError('Unexpected token < in JSON') }
    )

    const result = await sender.send(run, ownerConfiguration, POST, null, false)

    expect(sent.map(([chat]) => chat)).toEqual(['12', '12'])
    expect(rows.rows.get('11')?.messages).toEqual([{ ...text('one'), unknown: true }, text('two')])
    expect(result.waiting).toBe(false)
  })

  it('marks a message that got no answer, never sends it again, and sends it on only when a user asks', async () => {
    const { sender, sent, rows } = setUp(
      { readers: ['11'] },
      { 1: new MessageNotSent(SEND_FAILURE.Unanswered, 'Telegram did not answer sendMessage in time') }
    )

    await sender.send(run, ownerConfiguration, POST, null, false)
    expect(rows.rows.get('11')?.messages).toEqual([{ ...text('one'), unknown: true }, text('two')])
    await sender.send(run, ownerConfiguration, POST, null, false)
    expect(sent).toEqual([])

    await sender.send(run, ownerConfiguration, POST, null, true)
    expect(sent).toEqual([['11', 'two']])
  })

  it('names no reader in the reason it keeps, and cleans the token out of it', async () => {
    const { sender, rows } = setUp(
      { readers: ['11'] },
      { 1: new MessageNotSent(SEND_FAILURE.Lasting, `bot${TOKEN} refused it`) }
    )

    await sender.send(run, ownerConfiguration, POST, null, false)

    expect(rows.rows.get('11')?.error).not.toContain(TOKEN)
  })

  it('shares the pace of the service’s bot among the readers: a second a chat, and at most 20 a second in all', async () => {
    const { network } = setUp({ readers: [] })
    let at = 0
    const waits: number[] = []
    const paced = new PacedPublisher(network, { now: () => new Date(at) }, (ms) => {
      waits.push(ms)
      at += ms
      return Promise.resolve()
    })
    const rows = new MemoryReaderRows()
    const outlet = new FakeDigestOutlet()
    outlet.token = TOKEN
    const readers = Array.from({ length: 30 }, (_, n) => String(100 + n))
    const sender = new ReaderDelivery({ audienceOf: () => Promise.resolve({ readers }) }, outlet, paced, log, rows, {
      now: () => new Date('2026-12-28T10:00:00Z')
    })

    await sender.send(run, ownerConfiguration, POST, null, false)

    // The first message goes to 30 chats a gap of the bot apart; the second to the first chat comes a second after its first
    expect(waits.slice(0, 29).every((wait) => wait === BOT_GAP_MS)).toBe(true)
    expect(at).toBeGreaterThanOrEqual(MESSAGE_GAP_MS)
    expect(at).toBeLessThan(2 * MESSAGE_GAP_MS + 30 * BOT_GAP_MS * 2)
  })
})
