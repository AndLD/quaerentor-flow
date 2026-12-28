import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import {
  DigestChats,
  DIGESTS_WAITING,
  type DigestBot,
  type DigestBots
} from '../../src/bots/application/digest-chats.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

const NOW = new Date('2026-12-21T10:00:00Z')
const bot = (over: Partial<DigestBot> = {}): DigestBot => ({
  botId: 'bot',
  userId: 'ann',
  name: 'News',
  state: 'active',
  pauseReason: null,
  digestOnly: true,
  joined: true,
  ...over
})

function setUp(
  found: DigestBot[],
  users: string[] = ['ann', 'bob'],
  readersAllowed?: (ownerId: string) => Promise<boolean>
): { chats: DigestChats; notifier: RecordingNotifier; done: string[] } {
  const done: string[] = []
  const store: DigestBots = { digestBots: () => Promise.resolve(found), usersWithDigest: () => Promise.resolve(users) }
  const notifier = new RecordingNotifier()
  const bots = {
    pauseWithoutChat: (id: string) => Promise.resolve(void done.push(`pause ${id}`)),
    resumeWithChat: (id: string) => Promise.resolve(void done.push(`resume ${id}`))
  }
  return { chats: new DigestChats(store, bots, notifier, { now: () => NOW }, readersAllowed), notifier, done }
}

describe('the bots of the digests when their chat is left or joined', () => {
  it('pauses a bot with no other destination whose user has no chat, and tells the user', async () => {
    const { chats, notifier, done } = setUp([bot({ joined: false })])

    expect(await chats.sweep()).toEqual({ paused: 1, resumed: 0 })

    expect(done).toEqual(['pause bot'])
    expect(notifier.told).toEqual([expect.objectContaining({ userId: 'ann', kind: NOTIFICATION_KIND.BotPausedNoChat })])
  })

  it('leaves alone a bot with a chat, one with a channel too, and one that is paused by someone else', async () => {
    const { chats, done } = setUp([
      bot(),
      bot({ botId: 'two', joined: false, digestOnly: false }),
      bot({ botId: 'three', joined: false, state: 'paused', pauseReason: 'user' }),
      bot({ botId: 'four', joined: false, state: 'paused', pauseReason: 'failures' })
    ])

    expect(await chats.sweep()).toEqual({ paused: 0, resumed: 0 })
    expect(done).toEqual([])
  })

  it('brings back a bot it paused once the user joined again, or the bot has a channel to go to', async () => {
    const paused = { state: 'paused', pauseReason: 'no_chat' }
    const { chats, done } = setUp([
      bot({ ...paused }),
      bot({ ...paused, botId: 'two', joined: false, digestOnly: false }),
      bot({ ...paused, botId: 'three', joined: false })
    ])

    expect(await chats.sweep()).toEqual({ paused: 0, resumed: 2 })
    expect(done).toEqual(['resume bot', 'resume two'])
  })

  describe('with the readers of a bot (task 27.2)', () => {
    it('leaves a bot working while one reader can be reached, though its user has no chat', async () => {
      const { chats, done } = setUp([bot({ joined: false, readers: 2 })], undefined, () => Promise.resolve(true))

      expect(await chats.sweep()).toEqual({ paused: 0, resumed: 0 })
      expect(done).toEqual([])
    })

    it('pauses it once its readers cannot be reached: none left, or the owner may not have them', async () => {
      const none = setUp([bot({ joined: false, readers: 0 })], undefined, () => Promise.resolve(true))
      const held = setUp([bot({ joined: false, readers: 2 })], undefined, () => Promise.resolve(false))
      const unasked = setUp([bot({ joined: false, readers: 2 })])

      expect(await none.chats.sweep()).toEqual({ paused: 1, resumed: 0 })
      expect(await held.chats.sweep()).toEqual({ paused: 1, resumed: 0 })
      expect(await unasked.chats.sweep()).toEqual({ paused: 1, resumed: 0 })
    })

    it('brings back a bot it paused once a reader can be reached', async () => {
      const paused = { state: 'paused', pauseReason: 'no_chat', joined: false }
      const { chats, done } = setUp([bot({ ...paused, readers: 1 })], undefined, () => Promise.resolve(true))

      expect(await chats.sweep()).toEqual({ paused: 0, resumed: 1 })
      expect(done).toEqual(['resume bot'])
    })
  })

  it('tells the users of a digest once while the service’s bot is refused, and settles it when it answers', async () => {
    const { chats, notifier } = setUp([])

    await chats.serviceBot(true)
    expect([...notifier.ongoing.keys()]).toEqual([`ann ${DIGESTS_WAITING}`, `bob ${DIGESTS_WAITING}`])
    expect(notifier.told.map(({ kind }) => kind)).toEqual([
      NOTIFICATION_KIND.DigestsWaiting,
      NOTIFICATION_KIND.DigestsWaiting
    ])
    await chats.serviceBot(false)
    expect(notifier.settled).toEqual([`ann ${DIGESTS_WAITING}`, `bob ${DIGESTS_WAITING}`])
  })
})
