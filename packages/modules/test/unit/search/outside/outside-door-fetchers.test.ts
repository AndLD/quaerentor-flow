import type { DataRequestSpec } from '../../../../src/search/application/data-requests.js'
import { DataRequestFailed } from '../../../../src/search/application/guarded-fetcher.js'
import { type OutsideEvent, OutsideDoor, OutsideNoTurn } from '../../../../src/search/application/outside-door.js'
import {
  type ChoiceScope,
  type OutsideTransport,
  TransportUnavailable
} from '../../../../src/search/application/outside-transport.js'
import { NO_LIMIT, type SourceLimit } from '../../../../src/search/domain/outside-limit.js'
import { InMemoryTurns } from '../../../../src/queue/index.js'

const SPEC: DataRequestSpec = { method: 'GET', url: 'https://news.example/rss', headers: {}, feed: true }

const transport = (
  address: string,
  behaviour: () => Promise<void> = () => Promise.resolve()
): OutsideTransport & { sent: number } => {
  const kept = {
    address,
    sent: 0,
    fetch: async () => {
      kept.sent += 1
      await behaviour()
      return { status: 200, contentType: 'text/xml', body: address }
    }
  }
  return kept
}

describe('the door with several servers to fetch at', () => {
  let limit: SourceLimit
  let candidates: () => OutsideTransport[]
  const scopes: ChoiceScope[] = []
  const events: OutsideEvent[] = []

  const door = (): OutsideDoor =>
    new OutsideDoor({
      limits: { limitOf: () => Promise.resolve(limit) },
      turns: new InMemoryTurns(),
      choice: {
        candidatesOf: (_source, scope) => {
          if (scope !== undefined) scopes.push(scope)
          return candidates()
        }
      },
      observer: { observe: (event) => events.push(event) },
      chance: () => 0
    })

  beforeEach(() => {
    limit = NO_LIMIT
    scopes.length = 0
    events.length = 0
  })

  it('asks another server when the first could not take a request, which was never sent', async () => {
    const down = transport('down', () => Promise.reject(new TransportUnavailable('down', 'no connection')))
    const other = transport('other')
    let left = [down, other]
    candidates = () => left
    // As the choice leaves out a server that did not answer
    const original = down.fetch.bind(down)
    down.fetch = (spec: DataRequestSpec) => {
      left = [other]
      return original(spec)
    }

    const answer = await door().send({ source: 'news.example', maxWaitMs: 1000, spec: SPEC })

    expect(answer.body).toBe('other')
    expect(events).toEqual([expect.objectContaining({ address: 'other', outcome: 'answered' })])
  })

  it('has no turn when every server that may read the source is gone, and says so', async () => {
    const down = transport('down', () => Promise.reject(new TransportUnavailable('down', 'no connection')))
    let left = [down]
    candidates = () => left
    down.fetch = () => {
      left = []
      return Promise.reject(new TransportUnavailable('down', 'no connection'))
    }

    await expect(door().send({ source: 'news.example', maxWaitMs: 1000, spec: SPEC })).rejects.toBeInstanceOf(
      OutsideNoTurn
    )
  })

  it('waits for a server that the rules give the source but that is out for a moment, and has no turn only when it comes too late', async () => {
    const back = transport('back')
    let out = true
    candidates = () => (out ? [] : [back])
    const waiting = new OutsideDoor({
      limits: { limitOf: () => Promise.resolve(limit) },
      turns: new InMemoryTurns(),
      choice: { candidatesOf: () => candidates(), outForNow: () => out },
      observer: { observe: () => undefined }
    })

    const answer = waiting.send({ source: 'news.example', maxWaitMs: 5000, spec: SPEC })
    setTimeout(() => {
      out = false
    }, 300)

    expect((await answer).body).toBe('back')
    out = true
    await expect(waiting.send({ source: 'news.example', maxWaitMs: 400, spec: SPEC })).rejects.toBeInstanceOf(
      OutsideNoTurn
    )
  })

  it('never takes a request from the server that sent it: one that failed after it was sent is not given to another', async () => {
    const lost = transport('lost', () => Promise.reject(new DataRequestFailed('the connection was lost')))
    const other = transport('other')
    candidates = () => [lost, other]

    await expect(door().send({ source: 'news.example', maxWaitMs: 1000, spec: SPEC })).rejects.toBeInstanceOf(
      DataRequestFailed
    )
    expect(other.sent).toBe(0)
  })

  it('chooses the server when the turn comes, by the rules of that moment, for a request that waited', async () => {
    limit = { ...NO_LIMIT, pause: { fromMs: 400, toMs: 400 } }
    const first = transport('first')
    const second = transport('second')
    let rules: OutsideTransport[] = [first]
    candidates = () => rules
    const one = door()

    const early = one.send({ source: 'news.example', maxWaitMs: 5000, spec: SPEC })
    await early
    // The second request is not sent yet when the rules change: it belongs to its source, and no server
    const late = one.send({ source: 'news.example', maxWaitMs: 5000, spec: SPEC })
    rules = [second]
    const answer = await late

    expect(answer.body).toBe('second')
    expect([first.sent, second.sent]).toEqual([1, 1])
  })

  it('asks for the main server alone when a request holds a key, in its key, its keys, its headers or its body', async () => {
    candidates = () => [transport('main')]
    const one = door()

    await one.send({ source: 'news.example', maxWaitMs: 1000, spec: SPEC })
    await one.send({ source: 'tavily', key: 'k1', maxWaitMs: 1000, spec: SPEC })
    await one.send({ source: 'news.example', maxWaitMs: 1000, spec: { ...SPEC, keys: ['secret'] } })
    await one.send({
      source: 'news.example',
      maxWaitMs: 1000,
      spec: { ...SPEC, headers: { authorization: 'Bearer x' } }
    })
    await one.send({ source: 'news.example', maxWaitMs: 1000, spec: { ...SPEC, method: 'POST', body: { a: 'b' } } })

    expect(scopes.map(({ mainOnly }) => mainOnly)).toEqual([false, true, true, true, true])
  })

  it('asks the shared limit once for two servers that go out by one address, and gives the request to the one with fewer on their way', async () => {
    limit = { ...NO_LIMIT, pause: { fromMs: 1, toMs: 1 } }
    const asked: string[][] = []
    const turns = new InMemoryTurns()
    const take = turns.take.bind(turns)
    turns.take = (ask) => {
      asked.push([...ask.addresses])
      return take(ask)
    }
    const one = transport('shared')
    const other = transport('shared')
    candidates = () => [other, one]
    const shared = new OutsideDoor({
      limits: { limitOf: () => Promise.resolve(limit) },
      turns,
      choice: { candidatesOf: () => candidates() },
      observer: { observe: () => undefined }
    })

    await shared.send({ source: 'news.example', maxWaitMs: 1000, spec: SPEC })

    expect(asked).toEqual([['shared']])
    // The choice puts the one with fewer on their way first, and the door takes the first of the address granted
    expect([one.sent, other.sent]).toEqual([0, 1])
  })
})
