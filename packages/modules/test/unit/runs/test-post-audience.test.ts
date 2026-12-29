import { DIGEST_CHANNEL, NETWORK } from '@quaerentor/contracts'
import type { Database } from '../../../src/database/index.js'
import { ChannelTestReadersController } from '../../../src/runs/interfaces/runs.controller.js'
import { createTestPostAudience, TestPostAudience } from '../../../src/runs/application/test-post-audience.js'
import type { Bots } from '../../../src/bots/index.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'

const [main] = ownerConfiguration.destinations
if (main === undefined) throw new Error('the configuration has a destination')
const digest = (mode: 'live' | 'test' | 'off'): typeof ownerConfiguration => ({
  ...ownerConfiguration,
  destinations: [{ ...main, id: 'digest', network: NETWORK.Digest, channel: DIGEST_CHANNEL, mode }]
})
const bot = (mode: 'live' | 'test' | 'off'): { id: string; configuration: typeof ownerConfiguration } => ({
  id: 'bot',
  configuration: digest(mode)
})
const feed = (readers: string[]): { audienceOf: () => Promise<{ readers: string[] }> } => ({
  audienceOf: () => Promise.resolve({ readers })
})

describe('how many readers a test post of the digest reaches (I-238)', () => {
  it('counts the readers that the rule lets the post go to, and not the owner’s own account twice', async () => {
    const audience = new TestPostAudience(feed(['1', '2', '3']), () => Promise.resolve('2'))

    expect(await audience.readersOf(bot('test'), 'owner', 'digest')).toBe(2)
    expect(
      await new TestPostAudience(feed(['1', '2']), () => Promise.resolve(null)).readersOf(bot('test'), 'o', 'digest')
    ).toBe(2)
  })

  it('counts none where the post would reach none: another mode, another destination, no reader, a feed that holds them', async () => {
    const audience = new TestPostAudience(feed(['1']), () => Promise.resolve(null))

    expect(await audience.readersOf(bot('live'), 'owner', 'digest')).toBe(0)
    expect(await audience.readersOf(bot('off'), 'owner', 'digest')).toBe(0)
    expect(await audience.readersOf(bot('test'), 'owner', 'other')).toBe(0)
    expect(await new TestPostAudience(feed([])).readersOf(bot('test'), 'owner', 'digest')).toBe(0)
    expect(await new TestPostAudience().readersOf(bot('test'), 'owner', 'digest')).toBe(0)
  })

  it('reads the owner’s own chat from the store', async () => {
    const database = {
      telegramChat: {
        findUnique: () => Promise.resolve({ userId: 'owner', chatId: 7n, name: 'ann', joinedAt: new Date(0) })
      }
    } as unknown as Database

    expect(await createTestPostAudience(database, feed(['7', '8'])).readersOf(bot('test'), 'owner', 'digest')).toBe(1)
  })

  it('counts every reader where the owner has joined no chat', async () => {
    const database = { telegramChat: { findUnique: () => Promise.resolve(null) } } as unknown as Database

    expect(await createTestPostAudience(database, feed(['7', '8'])).readersOf(bot('test'), 'owner', 'digest')).toBe(2)
  })

  it('is answered by the route as a number alone, and as a bot that is not there for a bot that is not the user’s', async () => {
    const audience = new TestPostAudience(feed(['1']), () => Promise.resolve(null))
    const found = { read: () => Promise.resolve({ ok: true, value: bot('test') }) } as unknown as Bots
    const missing = { read: () => Promise.resolve({ ok: false }) } as unknown as Bots
    const owner = { id: 'owner' } as never

    expect(await new ChannelTestReadersController(found, audience).readers(owner, 'bot', 'digest')).toEqual({
      readers: 1
    })
    await expect(
      new ChannelTestReadersController(missing, audience).readers(owner, 'bot', 'digest')
    ).rejects.toMatchObject({
      status: 404
    })
  })
})
