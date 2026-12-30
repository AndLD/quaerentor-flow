import { InMemoryFetcherStates } from '../../../src/queue/index.js'
import { stateOf } from '../../../src/queue/redis-fetcher-states.js'

describe('the state of the fetching servers, kept for the page of the admins', () => {
  it('keeps when a server began to answer, and when it began not to, and moves it only when what was seen changes', async () => {
    let now = 1000
    const states = new InMemoryFetcherStates(() => now)

    states.record('alpha', true)
    now = 5000
    states.record('alpha', true)
    expect((await states.all()).get('alpha')).toEqual({ answers: true, since: 1000, at: 5000 })

    now = 9000
    states.record('alpha', false)
    expect((await states.all()).get('alpha')).toEqual({ answers: false, since: 9000, at: 9000 })
    states.record('beta', true)
    expect([...(await states.all()).keys()].sort()).toEqual(['alpha', 'beta'])
  })

  it('reads a written state back, and a text that is no state as nothing', () => {
    expect(stateOf('{"answers":false,"since":5,"at":9}')).toEqual({ answers: false, since: 5, at: 9 })
    for (const text of ['not json', '{"answers":1,"since":5,"at":9}', '{"answers":true}', 'null']) {
      expect(stateOf(text)).toBeUndefined()
    }
  })
})
