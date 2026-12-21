import { type BotConfiguration } from '@quaerentor/contracts'
import { RUN_TRIGGER } from '@quaerentor/kernel'
import { destinationsOfRun, destinationsToRewrite } from '../../../src/runs/application/run-destinations.js'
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
})
