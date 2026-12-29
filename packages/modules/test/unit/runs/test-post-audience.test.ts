import { DIGEST_CHANNEL, NETWORK } from '@quaerentor/contracts'
import type { Database } from '../../../src/database/index.js'
import { runAnswerOf } from '../../../src/runs/index.js'
import type { StoredRun } from '../../../src/runs/index.js'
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
    expect(
      await new TestPostAudience(feed([]), () => Promise.resolve(null)).readersOf(bot('test'), 'owner', 'digest')
    ).toBe(0)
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

describe('a run as the API answers it (the optional parts, I-238)', () => {
  const base = {
    id: 'run',
    botId: 'bot',
    userId: 'owner',
    runnerGroup: 'g',
    trigger: 'manual',
    state: 'published',
    botVersion: -3,
    stages: {},
    createdAt: new Date(0),
    updatedAt: new Date(1000)
  } as unknown as StoredRun
  const at = new Date('2026-12-29T10:00:00Z')

  it('carries what the run has and nothing it has not', () => {
    const plain = runAnswerOf({ ...base, botVersion: 3 })
    expect(plain).not.toHaveProperty('byAdmin')
    expect(plain).not.toHaveProperty('draft')
    expect(plain).not.toHaveProperty('review')

    const full = runAnswerOf({
      ...base,
      byAdmin: true,
      wider: true,
      delivered: true,
      skipReason: 'limit',
      timeWindow: { from: at, to: at },
      review: {
        state: 'published',
        waitHours: 24,
        atEnd: 'drop',
        freeItems: false,
        itemsFreed: false,
        edited: true,
        expiresAt: at,
        remindedAt: at,
        decidedAt: at,
        decidedBy: 'someone'
      }
    } as unknown as StoredRun)
    expect(full).toMatchObject({
      byAdmin: true,
      wider: true,
      delivered: true,
      draft: true,
      skipReason: 'limit',
      timeWindow: { from: at.toISOString(), to: at.toISOString() },
      review: { byWait: false, decidedBy: 'someone', expiresAt: at.toISOString() }
    })
    expect(
      runAnswerOf({ ...base, review: { state: 'published', waitHours: 1 } } as unknown as StoredRun).review
    ).toMatchObject({
      byWait: true
    })
  })
})
