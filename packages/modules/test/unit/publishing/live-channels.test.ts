import { DIGEST_CHANNEL, NETWORK } from '@quaerentor/contracts'
import { anyLiveChannel } from '../../../src/publishing/application/live-channels.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'

const [main] = ownerConfiguration.destinations
if (main === undefined) throw new Error('the configuration has a destination')
const run = { id: 'run', userId: 'owner', botId: 'bot' }
const digest = (mode: 'live' | 'test' | 'off'): typeof main => ({
  ...main,
  id: 'digest',
  network: NETWORK.Digest,
  channel: DIGEST_CHANNEL,
  mode
})
const asked = (destinations: (typeof main)[], readers: string[]): Promise<boolean> =>
  anyLiveChannel(
    { newestOf: () => Promise.resolve({ version: 1, configuration: { ...ownerConfiguration, destinations } }) },
    { postsOf: () => Promise.resolve([{ destinationId: 'digest' }] as never) },
    run,
    { audienceOf: () => Promise.resolve({ readers }) }
  )

describe('the destinations a waiting post may still go to', () => {
  it('counts a live destination, and a digest that is off only while the bot has readers (task 27.2)', async () => {
    expect(await asked([digest('live')], [])).toBe(true)
    expect(await asked([digest('off')], ['5001'])).toBe(true)
    expect(await asked([digest('off')], [])).toBe(false)
    expect(await asked([digest('test')], ['5001'])).toBe(false)
  })

  it('counts nothing of a bot that is gone', async () => {
    const gone = await anyLiveChannel(
      { newestOf: () => Promise.resolve(null) },
      { postsOf: () => Promise.resolve([]) },
      run
    )
    expect(gone).toBe(false)
  })
})
