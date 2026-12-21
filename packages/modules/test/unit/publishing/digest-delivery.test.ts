import { DIGEST_CHANNEL } from '@quaerentor/contracts'
import { createLogger } from '../../../src/logging/index.js'
import type { Delivery } from '../../../src/publishing/application/delivery-repository.js'
import { DIGEST_STOPPED, DigestDelivery } from '../../../src/publishing/application/digest-delivery.js'
import { MessageNotSent, SEND_FAILURE } from '../../../src/publishing/application/network-publisher.js'
import { MESSAGE_KIND } from '../../../src/publishing/domain/delivery.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { FakeDigestOutlet } from '../../support/publishing/fake-digest-outlet.js'

const TOKEN = '999999999:AAserviceBotToken0000000000000000000'
const run = { userId: 'user', trigger: 'scheduled' } as const
const configuration = ownerConfiguration
const post: Delivery = {
  runId: 'run',
  destinationId: 'digest',
  botId: 'bot',
  chat: DIGEST_CHANNEL,
  messages: [
    { kind: MESSAGE_KIND.Text, body: 'one' },
    { kind: MESSAGE_KIND.Text, body: 'two' }
  ],
  state: 'pending'
}

/** The sender with a network that fails as `failures` say, call by call. */
function setUp(failures: (Error | null)[] = []): {
  outlet: FakeDigestOutlet
  sent: string[]
  sender: DigestDelivery
} {
  const outlet = new FakeDigestOutlet()
  outlet.token = TOKEN
  const sent: string[] = []
  const network = {
    send: (_token: string, _chat: string, { body }: { body: string }): Promise<number> => {
      const failure = failures.shift() ?? null
      if (failure !== null) return Promise.reject(failure)
      sent.push(body)
      return Promise.resolve(sent.length)
    },
    delete: () => Promise.resolve()
  }
  const sender = new DigestDelivery(outlet, network, createLogger({ service: 'runner', level: 'silent' }), (delivery) =>
    Promise.resolve(delivery)
  )
  return { outlet, sent, sender }
}

describe('the sending of a digest', () => {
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
      'no chat is joined',
      (outlet) => {
        outlet.chat = null
      },
      DIGEST_STOPPED.NoChat
    ]
  ]

  it.each(stops)('sends nothing and says why when %s', async (_name, stop, reason) => {
    const { outlet, sent, sender } = setUp()
    stop(outlet)

    const { delivery, waiting } = await sender.send(run, configuration, post, false)

    expect([sent, waiting, delivery.error]).toEqual([[], false, reason])
  })

  it.each([
    ['a limit of requests', new MessageNotSent(SEND_FAILURE.Passing, `limit ${TOKEN}`, 120_000)],
    ['a refused token of the service', new MessageNotSent(SEND_FAILURE.Lasting, '401', undefined, true, false, true)]
  ])('waits after %s, keeping what went out, with no token in the reason', async (_name, failure) => {
    const { sender } = setUp([null, failure])

    const { delivery, waiting } = await sender.send(run, configuration, post, false)

    expect(waiting).toBe(true)
    expect(delivery).toMatchObject({ state: 'partly', privateChat: '777', messages: [{ id: 1 }, { body: 'two' }] })
    expect(delivery.error).not.toContain(TOKEN)
  })

  it('stops a digest whose topics are not served for good, and waits where they could not be judged', async () => {
    const { sender, outlet, sent } = setUp()
    outlet.topics = false
    const refused = await sender.send(run, configuration, post, false)
    outlet.topics = new Error('no key')
    const unjudged = await sender.send(run, configuration, post, false)

    expect([sent, refused.waiting, refused.delivery.error]).toEqual([[], false, DIGEST_STOPPED.TopicRefused])
    expect([unjudged.waiting, unjudged.delivery.error]).toEqual([true, DIGEST_STOPPED.NotJudged])
  })

  it('does not wait for a chat that refused it, and takes a chat that blocked the bot out', async () => {
    const { sender, outlet } = setUp([new MessageNotSent(SEND_FAILURE.Lasting, 'blocked', undefined, true, true)])

    const { waiting } = await sender.send(run, configuration, post, false)

    expect([waiting, outlet.gone]).toEqual([false, ['777']])
  })

  it('does not split a post between two chats', async () => {
    const { sender, sent, outlet } = setUp([null, new MessageNotSent(SEND_FAILURE.Passing, 'limit')])
    const first = await sender.send(run, configuration, post, false)
    outlet.chat = '888'

    const moved = await sender.send(run, configuration, first.delivery, false)

    expect([sent, moved.delivery.error]).toEqual([['one'], DIGEST_STOPPED.ChatChanged])
  })

  it('leaves a message that got no answer to its user', async () => {
    const { sender, sent } = setUp([null, new MessageNotSent(SEND_FAILURE.Unanswered, 'no answer')])
    const first = await sender.send(run, configuration, post, false)

    const again = await sender.send(run, configuration, first.delivery, false)

    expect([again.delivery, sent]).toEqual([first.delivery, ['one']])
    expect(first.delivery.messages[1]).toMatchObject({ unknown: true })
  })

  it('lets a failure that is not the network’s through, and waits where the topics fail', async () => {
    const { sender, outlet } = setUp([new Error('the store')])
    await expect(sender.send(run, configuration, post, false)).rejects.toThrow('the store')

    outlet.topicsAllowed = () => Promise.reject(new Error('plain'))
    expect((await sender.send(run, configuration, post, false)).waiting).toBe(true)
  })
})
