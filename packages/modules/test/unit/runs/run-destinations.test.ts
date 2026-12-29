import { type BotConfiguration, DIGEST_CHANNEL, NETWORK } from '@quaerentor/contracts'
import { RUN_TRIGGER } from '@quaerentor/kernel'
import {
  destinationsOfRun,
  destinationsToRewrite,
  readersGetPost,
  readersOfRun
} from '../../../src/runs/application/run-destinations.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'

const [main] = ownerConfiguration.destinations
if (main === undefined) throw new Error('the configuration has a destination')
const modes = (...of: ('live' | 'test' | 'off')[]): Pick<BotConfiguration, 'destinations'> => ({
  destinations: of.map((mode, index) => ({
    ...main,
    id: `d${String(index)}`,
    channel: `@channel_${String(index)}`,
    mode
  }))
})
const ids = (destinations: readonly { id: string }[]): string[] => destinations.map(({ id }) => id)

describe('the destinations of a run by their modes (task 21.14)', () => {
  it('writes a scheduled run and a run now for the live channels alone', () => {
    const bot = modes('live', 'test', 'off', 'live')
    expect(ids(destinationsOfRun(bot, { trigger: RUN_TRIGGER.Scheduled }))).toEqual(['d0', 'd3'])
    expect(ids(destinationsOfRun(bot, { trigger: RUN_TRIGGER.Manual }))).toEqual(['d0', 'd3'])
  })

  it('writes a preview for the live channels, or for the test ones where none is live, and never for one that is off', () => {
    expect(ids(destinationsOfRun(modes('live', 'test'), { trigger: RUN_TRIGGER.Preview }))).toEqual(['d0'])
    expect(ids(destinationsOfRun(modes('off', 'test', 'test'), { trigger: RUN_TRIGGER.Preview }))).toEqual(['d1', 'd2'])
    expect(destinationsOfRun(modes('off'), { trigger: RUN_TRIGGER.Preview })).toEqual([])
  })

  it('writes a channel test for its own channel, whether it is live or a test, and not when it is off', () => {
    const bot = modes('live', 'test', 'off')
    const test = (destinationId: string): string[] =>
      ids(destinationsOfRun(bot, { trigger: RUN_TRIGGER.ChannelTest, destinationId }))
    expect(test('d0')).toEqual(['d0'])
    expect(test('d1')).toEqual(['d1'])
    expect(test('d2')).toEqual([])
    expect(test('gone')).toEqual([])
  })

  it('writes a post again for the channels live now, but not for one that was not live when the run started', () => {
    const original = modes('live', 'test', 'off')
    const now = modes('live', 'live', 'live')
    const added = { destinations: [...now.destinations, { ...main, id: 'new', channel: '@channel_new' }] }
    expect(ids(destinationsToRewrite({ trigger: RUN_TRIGGER.Manual }, original, now))).toEqual(['d0'])
    // A channel added since the run is written for, and a channel switched off since is not
    expect(ids(destinationsToRewrite({ trigger: RUN_TRIGGER.Manual }, original, added))).toEqual(['d0', 'new'])
    expect(destinationsToRewrite({ trigger: RUN_TRIGGER.Manual }, modes('live'), modes('off'))).toEqual([])
  })

  it('writes a channel test again for its channel, which was a test when it was pressed', () => {
    const target = { trigger: RUN_TRIGGER.ChannelTest, destinationId: 'd1' }
    expect(ids(destinationsToRewrite(target, modes('live', 'test'), modes('live', 'test')))).toEqual(['d1'])
    expect(destinationsToRewrite(target, modes('live', 'test'), modes('live', 'off'))).toEqual([])
  })

  describe('with the readers of a bot (task 27.2)', () => {
    const digest = (mode: 'live' | 'test' | 'off'): Pick<BotConfiguration, 'destinations'> => ({
      destinations: [
        { ...main, id: 'digest', network: NETWORK.Digest, channel: DIGEST_CHANNEL, mode },
        ...modes('test').destinations
      ]
    })

    it('writes the digest whose owner’s own chat is off, for a run that publishes for good, and for no other', () => {
      expect(ids(destinationsOfRun(digest('off'), { trigger: RUN_TRIGGER.Scheduled }, true))).toEqual(['digest'])
      expect(ids(destinationsOfRun(digest('off'), { trigger: RUN_TRIGGER.Manual }, true))).toEqual(['digest'])
      expect(destinationsOfRun(digest('off'), { trigger: RUN_TRIGGER.Scheduled })).toEqual([])
      expect(destinationsOfRun(digest('off'), { trigger: RUN_TRIGGER.Test }, true)).toEqual([])
      // A preview is shown, not sent: the digest that is off gets none, the test channel beside it does
      expect(ids(destinationsOfRun(digest('off'), { trigger: RUN_TRIGGER.Preview }, true))).toEqual(['d0'])
      expect(
        destinationsOfRun(digest('off'), { trigger: RUN_TRIGGER.ChannelTest, destinationId: 'digest' }, true)
      ).toEqual([])
    })

    it('writes nothing more for a digest that is a test, and nothing for a channel that is off', () => {
      expect(destinationsOfRun(digest('test'), { trigger: RUN_TRIGGER.Scheduled }, true)).toEqual([])
      expect(destinationsOfRun(modes('off'), { trigger: RUN_TRIGGER.Scheduled }, true)).toEqual([])
    })

    it('writes the digest again for the readers, though it was off when the run started', () => {
      expect(ids(destinationsToRewrite({ trigger: RUN_TRIGGER.Manual }, digest('off'), digest('off'), true))).toEqual([
        'digest'
      ])
      expect(destinationsToRewrite({ trigger: RUN_TRIGGER.Manual }, digest('off'), digest('off'))).toEqual([])
    })

    it('asks the feed only where it can change what is written', async () => {
      const asked: string[] = []
      const feed = {
        audienceOf: (botId: string) => {
          asked.push(botId)
          return Promise.resolve({ readers: ['1'] })
        }
      }
      const run = { trigger: RUN_TRIGGER.Scheduled, botId: 'bot', userId: 'user' }
      expect(await readersOfRun(feed, modes('live'), run)).toBe(false)
      expect(await readersOfRun(feed, digest('live'), run)).toBe(false)
      expect(await readersOfRun(feed, digest('off'), { ...run, trigger: RUN_TRIGGER.Preview })).toBe(false)
      expect(asked).toEqual([])
      expect(await readersOfRun(feed, digest('off'), run)).toBe(true)
      expect(await readersOfRun({ audienceOf: () => Promise.resolve({ readers: [] }) }, digest('off'), run)).toBe(false)
    })
  })
  describe('who the post of a destination goes to among the readers (I-238)', () => {
    const digestIn = (
      mode: 'live' | 'test' | 'off'
    ): Pick<BotConfiguration, 'destinations'>['destinations'][number] => ({
      ...main,
      id: 'digest',
      network: NETWORK.Digest,
      channel: DIGEST_CHANNEL,
      mode
    })
    const test = { trigger: RUN_TRIGGER.ChannelTest, destinationId: 'digest' }

    it('gives the readers the test post of the digest pressed in its test mode, and of no other mode', () => {
      expect(readersGetPost(digestIn('test'), test)).toBe(true)
      expect(readersGetPost(digestIn('live'), test)).toBe(false)
      expect(readersGetPost(digestIn('off'), test)).toBe(false)
    })

    it('gives them nothing of a test pressed for another destination, of a channel, a preview and the free test', () => {
      expect(readersGetPost(digestIn('test'), { trigger: RUN_TRIGGER.ChannelTest, destinationId: 'other' })).toBe(false)
      expect(readersGetPost(digestIn('test'), { trigger: RUN_TRIGGER.ChannelTest })).toBe(false)
      expect(
        readersGetPost({ ...main, mode: 'test' }, { trigger: RUN_TRIGGER.ChannelTest, destinationId: main.id })
      ).toBe(false)
      expect(readersGetPost(digestIn('test'), { trigger: RUN_TRIGGER.Preview })).toBe(false)
      expect(readersGetPost(digestIn('live'), { trigger: RUN_TRIGGER.Test })).toBe(false)
    })

    it('keeps the posts that are published for good as they were: the digest live or off, and not a test', () => {
      for (const trigger of [RUN_TRIGGER.Scheduled, RUN_TRIGGER.Manual]) {
        expect(readersGetPost(digestIn('live'), { trigger })).toBe(true)
        expect(readersGetPost(digestIn('off'), { trigger })).toBe(true)
        expect(readersGetPost(digestIn('test'), { trigger })).toBe(false)
      }
    })
  })
})
