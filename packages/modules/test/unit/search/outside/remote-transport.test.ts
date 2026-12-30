import {
  DataRequestFailed,
  type DataRequestStep,
  type GuardedFetcher
} from '../../../../src/search/application/guarded-fetcher.js'
import { TransportUnavailable } from '../../../../src/search/application/outside-transport.js'
import { RemoteTransport } from '../../../../src/search/infrastructure/outside/remote-transport.js'

const SPEC = { method: 'GET', url: 'https://news.example/rss', headers: {}, feed: true } as const
const STEP: DataRequestStep = {
  method: 'GET',
  url: new URL('https://news.example/'),
  headers: {},
  signal: AbortSignal.timeout(1000)
}
const answer = { status: 200, contentType: 'text/xml', body: 'ok' }

describe('the transport that fetches at a fetching server', () => {
  it('goes out by the public address of the server, over the steps that the server takes', async () => {
    const transport = new RemoteTransport('out-one', { send: () => Promise.resolve(answer) }, (steps) => ({
      fetch: (spec) =>
        steps.send({ method: 'GET', url: new URL(spec.url), headers: {}, signal: AbortSignal.timeout(1000) })
    }))

    expect(transport.address).toBe('out-one')
    expect(await transport.fetch(SPEC)).toEqual(answer)
  })

  it('is never given a request that may hold a key', async () => {
    const transport = new RemoteTransport('out', { send: () => Promise.resolve(answer) }, () => ({
      fetch: () => Promise.resolve(answer)
    }))

    await expect(transport.fetch({ ...SPEC, keys: ['k'] })).rejects.toThrow(/may hold a key/)
  })

  it('passes on a server that could not take the first step, which the door gives to another, and fails one that stopped after it answered', async () => {
    const stops = (answers: number): GuardedFetcher => {
      let sent = 0
      return {
        send: () => {
          sent += 1
          return sent <= answers
            ? Promise.resolve(answer)
            : Promise.reject(new TransportUnavailable('out', 'no connection'))
        }
      }
    }
    const twoSteps = (steps: GuardedFetcher): { fetch: () => Promise<typeof answer> } => ({
      fetch: async () => {
        await steps.send(STEP)
        return steps.send(STEP)
      }
    })

    await expect(new RemoteTransport('out', stops(0), () => twoSteps(stops(0))).fetch(SPEC)).rejects.toBeInstanceOf(
      TransportUnavailable
    )
    const afterOne = stops(1)
    await expect(
      new RemoteTransport('out', afterOne, (counted) => ({
        fetch: async () => {
          await counted.send(STEP)
          return counted.send(STEP)
        }
      })).fetch(SPEC)
    ).rejects.toBeInstanceOf(DataRequestFailed)
  })
})
