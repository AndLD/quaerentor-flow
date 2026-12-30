import { createServer, request } from 'node:http'
import { createServer as createTcpServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { TransportUnavailable } from '../../../../src/search/application/outside-transport.js'
import {
  DataRequestFailed,
  DataRequestRefused,
  type DataRequestStep
} from '../../../../src/search/application/guarded-fetcher.js'
import { HttpsGuardedFetcher } from '../../../../src/search/infrastructure/data-requests/https-guarded-fetcher.js'
import { RemoteGuardedFetcher } from '../../../../src/search/infrastructure/outside/remote-guarded-fetcher.js'
import { makeCertificate, TestFetcher } from '../../../support/search/fetcher-fixture.js'

const step = (
  url: string,
  extra: { headers?: Record<string, string>; maxAnswerBytes?: number } = {}
): DataRequestStep => ({
  method: 'GET' as const,
  url: new URL(url),
  headers: extra.headers ?? {},
  signal: AbortSignal.timeout(5000),
  ...(extra.maxAnswerBytes !== undefined && { maxAnswerBytes: extra.maxAnswerBytes })
})

/** One raw call to a server, to see what it answers a caller that is no fetching client. */
const call = (
  fetcher: TestFetcher,
  options: { method?: string; path: string; token?: string; body?: string }
): Promise<{ status: number; text: string }> =>
  new Promise((resolve, reject) => {
    const outgoing = request(
      fetcher.address,
      {
        method: options.method ?? 'GET',
        path: options.path,
        headers: options.token === undefined ? {} : { authorization: `Bearer ${options.token}` }
      },
      (response) => {
        const chunks: Buffer[] = []
        response.on('data', (chunk: Buffer) => {
          chunks.push(chunk)
        })
        response.on('end', () => {
          resolve({ status: response.statusCode ?? 0, text: Buffer.concat(chunks).toString() })
        })
      }
    )
    outgoing.on('error', reject)
    outgoing.end(options.body)
  })

describe('the fetching server', () => {
  let fetcher: TestFetcher
  let client: RemoteGuardedFetcher

  beforeEach(async () => {
    fetcher = new TestFetcher('second')
    await fetcher.start()
    client = new RemoteGuardedFetcher({ address: fetcher.address, secret: fetcher.secret })
  })

  afterEach(async () => {
    await fetcher.stop()
  })

  it('answers a caller that knows the secret with the answer of the site, and tells the caller that it is ready', async () => {
    await expect(client.ready()).resolves.toBeUndefined()

    const answer = await client.send(step('https://news.example/rss?q=1'))

    expect(answer).toEqual({ status: 200, contentType: 'text/xml', body: 'from second' })
    expect(fetcher.guard.steps.map(({ url }) => url)).toEqual(['https://news.example/rss?q=1'])
  })

  it('answers nothing to a caller that does not know the secret, on any path, and fetches nothing', async () => {
    for (const token of [undefined, 'wrong', `${fetcher.secret}x`, '']) {
      for (const path of ['/v1/step', '/v1/ready', '/', '/anything']) {
        for (const method of ['GET', 'POST']) {
          expect(await call(fetcher, { method, path, ...(token !== undefined && { token }), body: '{}' })).toEqual({
            status: 401,
            text: ''
          })
        }
      }
    }
    expect(fetcher.guard.steps).toEqual([])
  })

  it('tells the main server that it is not told the secret, as a server that was never asked, so that another is asked', async () => {
    const wrong = new RemoteGuardedFetcher({ address: fetcher.address, secret: 'not-the-secret-not-the-secret-not-it' })

    await expect(wrong.send(step('https://news.example/rss'))).rejects.toBeInstanceOf(TransportUnavailable)
    await expect(wrong.ready()).rejects.toBeInstanceOf(TransportUnavailable)
    expect(fetcher.guard.steps).toEqual([])
  })

  it('asks no more than a step: unknown paths, other methods and bodies that are not a step are refused', async () => {
    const withSecret = { token: fetcher.secret }

    expect((await call(fetcher, { ...withSecret, path: '/nothing' })).status).toBe(404)
    expect((await call(fetcher, { ...withSecret, method: 'POST', path: '/v1/ready' })).status).toBe(404)
    expect((await call(fetcher, { ...withSecret, method: 'POST', path: '/v1/step', body: 'nonsense' })).status).toBe(
      400
    )
    expect(
      (
        await call(fetcher, {
          ...withSecret,
          method: 'POST',
          path: '/v1/step',
          body: JSON.stringify({ method: 'POST', url: 'https://a.example/', headers: {}, body: '{}' })
        })
      ).status
    ).toBe(400)
    expect(
      (
        await call(fetcher, {
          ...withSecret,
          method: 'POST',
          path: '/v1/step',
          body: JSON.stringify({ method: 'GET', url: 'https://a.example/', headers: {}, body: 'x' })
        })
      ).status
    ).toBe(400)
    expect(
      (await call(fetcher, { ...withSecret, method: 'POST', path: '/v1/step', body: 'x'.repeat(70_000) })).status
    ).toBe(413)
    expect(fetcher.guard.steps).toEqual([])
  })

  it('refuses an address that is not HTTPS and one with a user in it, as a guard does', async () => {
    await expect(client.send(step('http://news.example/rss'))).rejects.toMatchObject({ refusal: 'not-https' })
    await expect(client.send(step('https://user:pass@news.example/rss'))).rejects.toMatchObject({
      refusal: 'forbidden-address'
    })
    expect(fetcher.guard.steps).toEqual([])
  })

  it('refuses a private address by the guard of addresses that it applies itself, by number and by a name that resolves to one', async () => {
    const guarded = new TestFetcher('guarded', undefined, new HttpsGuardedFetcher())
    await guarded.start()
    const guardedClient = new RemoteGuardedFetcher({ address: guarded.address, secret: guarded.secret })
    try {
      for (const url of [
        'https://127.0.0.1:9/feed',
        'https://[::1]:9/feed',
        'https://10.0.0.5/feed',
        'https://169.254.169.254/latest',
        'https://localhost:9/feed'
      ]) {
        await expect(guardedClient.send(step(url))).rejects.toMatchObject({ refusal: 'forbidden-address' })
      }
    } finally {
      await guarded.stop()
    }
  })

  it('passes on only the headers that hold no secret, and never asks for more than the largest answer it fetches', async () => {
    const seen: unknown[] = []
    fetcher.guard.behave = (received) => {
      seen.push([received.headers, received.maxAnswerBytes, received.method])
      return Promise.resolve({ status: 200, contentType: '', body: '' })
    }

    await client.send(
      step('https://news.example/rss', {
        headers: { Accept: 'text/xml', Authorization: 'Bearer leaked', 'X-Api-Key': 'leaked', Cookie: 'leaked' },
        maxAnswerBytes: 999_999_999
      })
    )
    await client.send(step('https://news.example/rss'))

    expect(seen).toEqual([
      [{ Accept: 'text/xml' }, 10 * 1024 * 1024, 'GET'],
      [{}, 1024 * 1024, 'GET']
    ])
  })

  it('carries what a guard decided: a refusal, a failure with its status and the wait the site named, and a redirect', async () => {
    fetcher.guard.behave = () => Promise.reject(new DataRequestRefused('too-large', 'big.example'))
    await expect(client.send(step('https://big.example/'))).rejects.toMatchObject({
      refusal: 'too-large',
      host: 'big.example'
    })

    fetcher.guard.behave = () => Promise.reject(new DataRequestFailed('x answered 429', 429, 90_000))
    await expect(client.send(step('https://x.example/'))).rejects.toMatchObject({ status: 429, retryAfterMs: 90_000 })

    fetcher.guard.behave = () => Promise.reject(new Error('anything else'))
    await expect(client.send(step('https://x.example/'))).rejects.toBeInstanceOf(DataRequestFailed)

    fetcher.guard.behave = () =>
      Promise.resolve({ status: 302, contentType: '', body: '', location: 'https://y.example/' })
    await expect(client.send(step('https://x.example/'))).resolves.toMatchObject({
      status: 302,
      location: 'https://y.example/'
    })
  })

  it('says that it is full above its number of steps at once, and the main server asks another then', async () => {
    const full = new TestFetcher('full')
    await full.start(1)
    const fullClient = new RemoteGuardedFetcher({ address: full.address, secret: full.secret })
    let release = (): void => undefined
    full.guard.behave = () =>
      new Promise((resolve) => {
        release = () => {
          resolve({ status: 200, contentType: '', body: 'late' })
        }
      })
    try {
      const first = fullClient.send(step('https://news.example/a'))
      await new Promise((resolve) => setTimeout(resolve, 100))

      await expect(fullClient.send(step('https://news.example/b'))).rejects.toBeInstanceOf(TransportUnavailable)
      release()
      await expect(first).resolves.toMatchObject({ body: 'late' })
      full.guard.behave = () => Promise.resolve({ status: 200, contentType: '', body: 'again' })
      await expect(fullClient.send(step('https://news.example/c'))).resolves.toMatchObject({ body: 'again' })
    } finally {
      await full.stop()
    }
  })

  it('is no server at all when nothing listens, and a request that was sent and lost is a failure, not an unavailable server', async () => {
    const stopped = new RemoteGuardedFetcher({ address: 'http://localhost:9', secret: fetcher.secret })
    await expect(stopped.send(step('https://news.example/rss'))).rejects.toBeInstanceOf(TransportUnavailable)

    fetcher.guard.behave = () =>
      new Promise(() => {
        // Never answers: the server is stopped under it
      })
    const lost = client.send(step('https://news.example/rss'))
    await new Promise((resolve) => setTimeout(resolve, 100))
    await fetcher.stop()

    await expect(lost).rejects.toBeInstanceOf(DataRequestFailed)
  })

  it('refuses a step as a timeout when the time of the whole request has passed', async () => {
    fetcher.guard.behave = () =>
      new Promise(() => {
        // Never answers
      })

    await expect(
      client.send({ ...step('https://news.example/rss'), signal: AbortSignal.timeout(150) })
    ).rejects.toMatchObject({ refusal: 'timeout' })
  })

  it('logs the host and the outcome, and never an address with its query, a header or the secret', async () => {
    await client.send(
      step('https://news.example/rss/private-path?token=QUERYSECRET', {
        headers: { accept: 'x', 'user-agent': 'HEADERVALUE' }
      })
    )
    await call(fetcher, { path: '/v1/step', token: 'WRONGTOKEN', method: 'POST', body: '{}' })

    const log = fetcher.logged.join('\n')
    expect(log).toContain('news.example')
    for (const hidden of ['QUERYSECRET', 'private-path', 'HEADERVALUE', 'WRONGTOKEN', fetcher.secret]) {
      expect(log).not.toContain(hidden)
    }
  })
})

describe('a server that answers what a fetching server would not', () => {
  it('has failed the step it was sent, which no other server takes over, when it answers 200 with what is not understood', async () => {
    const odd = createServer((_request, response) => {
      response.writeHead(200).end('{"result":"refused","refusal":"a-new-reason","host":"x"}')
    })
    await new Promise<void>((resolve) => odd.listen(0, '127.0.0.1', resolve))
    try {
      const client = new RemoteGuardedFetcher({
        address: `http://localhost:${String((odd.address() as AddressInfo).port)}`,
        secret: 'x'.repeat(40)
      })

      await expect(client.send(step('https://news.example/rss'))).rejects.toBeInstanceOf(DataRequestFailed)
    } finally {
      odd.close()
    }
  })

  it('does not pass its own refusals on as the status of the site', async () => {
    const own = createServer((_request, response) => {
      response.writeHead(500).end()
    })
    await new Promise<void>((resolve) => own.listen(0, '127.0.0.1', resolve))
    try {
      const client = new RemoteGuardedFetcher({
        address: `http://localhost:${String((own.address() as AddressInfo).port)}`,
        secret: 'x'.repeat(40)
      })

      await expect(client.send(step('https://news.example/rss'))).rejects.toMatchObject({ status: undefined })
    } finally {
      own.close()
    }
  })
})

describe('a fetching server that the main server cannot count on', () => {
  const listen = async (
    handler: Parameters<typeof createServer>[1]
  ): Promise<{ address: string; stop: () => void }> => {
    const server = createServer(handler)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    return {
      address: `http://localhost:${String((server.address() as AddressInfo).port)}`,
      stop: () => {
        server.closeAllConnections()
        server.close()
      }
    }
  }
  const SECRET = 'x'.repeat(40)

  it('fails a step that it took and that got no answer in the time of a step, as sent and lost', async () => {
    const silent = await listen(() => undefined)
    try {
      const client = new RemoteGuardedFetcher({ address: silent.address, secret: SECRET, stepMs: 150 })

      await expect(client.send(step('https://news.example/rss'))).rejects.toBeInstanceOf(DataRequestFailed)
    } finally {
      silent.stop()
    }
  })

  it('is not available when it is not connected in time, as a machine that does not answer is', async () => {
    // A plain server where TLS is asked: the connection is made and the handshake never ends
    const tcp = createTcpServer(() => undefined)
    await new Promise<void>((resolve) => tcp.listen(0, '127.0.0.1', resolve))
    try {
      const client = new RemoteGuardedFetcher({
        address: `https://localhost:${String((tcp.address() as AddressInfo).port)}`,
        secret: SECRET,
        connectMs: 150
      })

      await expect(client.send(step('https://news.example/rss'))).rejects.toBeInstanceOf(TransportUnavailable)
    } finally {
      tcp.close()
    }
  })

  it('is not available as a fetching server when what answers at its address is none', async () => {
    const other = await listen((_request, response) => {
      response.writeHead(404).end()
    })
    try {
      const client = new RemoteGuardedFetcher({ address: other.address, secret: SECRET })

      await expect(client.send(step('https://news.example/rss'))).rejects.toMatchObject({
        reason: 'it is no fetching server'
      })
    } finally {
      other.stop()
    }
  })

  it('refuses an answer that is longer than a step can give, and fails one that is cut short', async () => {
    const big = await listen((_request, response) => {
      response.writeHead(200).end('x'.repeat(200_000))
    })
    const cut = await listen((_request, response) => {
      response.writeHead(200, { 'content-length': '1000' })
      response.write('{"result":')
      setTimeout(() => response.destroy(), 30)
    })
    try {
      await expect(
        new RemoteGuardedFetcher({ address: big.address, secret: SECRET }).send(
          step('https://news.example/rss', { maxAnswerBytes: 1 })
        )
      ).rejects.toMatchObject({ refusal: 'too-large' })
      await expect(
        new RemoteGuardedFetcher({ address: cut.address, secret: SECRET }).send(step('https://news.example/rss'))
      ).rejects.toBeInstanceOf(DataRequestFailed)
    } finally {
      big.stop()
      cut.stop()
    }
  })
})

describe('the fetching server asked badly', () => {
  it('reads an address that is no address as a failed step, and survives a caller that breaks off in the middle of a step', async () => {
    const fetcher = new TestFetcher('second')
    await fetcher.start()
    try {
      const client = new RemoteGuardedFetcher({ address: fetcher.address, secret: fetcher.secret })
      const garbled = await new Promise<string>((resolve) => {
        const outgoing = request(
          fetcher.address + '/v1/step',
          { method: 'POST', headers: { authorization: `Bearer ${fetcher.secret}` } },
          (response) => {
            const chunks: Buffer[] = []
            response.on('data', (chunk: Buffer) => chunks.push(chunk))
            response.on('end', () => {
              resolve(Buffer.concat(chunks).toString())
            })
          }
        )
        outgoing.end(JSON.stringify({ method: 'GET', url: 'not an address', headers: {} }))
      })
      expect(JSON.parse(garbled)).toMatchObject({ result: 'failed' })

      const port = Number(new URL(fetcher.address).port)
      await new Promise<void>((resolve) => {
        const broken = request(
          {
            host: '127.0.0.1',
            port,
            method: 'POST',
            path: '/v1/step',
            headers: { authorization: `Bearer ${fetcher.secret}`, 'content-length': '500' }
          },
          () => {
            resolve()
          }
        )
        broken.on('error', () => {
          resolve()
        })
        broken.write('{"method":')
        setTimeout(() => broken.destroy(), 50)
      })
      await expect(client.ready()).resolves.toBeUndefined()
    } finally {
      await fetcher.stop()
    }
  })
})

describe('the fetching server over TLS', () => {
  it('speaks it where it is given a certificate, and the main server trusts the certificate it is given and no other', async () => {
    const certificate = makeCertificate()
    const other = makeCertificate()
    const fetcher = new TestFetcher('tls')
    await fetcher.start(50, certificate)
    try {
      const trusting = new RemoteGuardedFetcher({
        address: fetcher.address,
        secret: fetcher.secret,
        ca: certificate.cert
      })
      const mistrusting = new RemoteGuardedFetcher({ address: fetcher.address, secret: fetcher.secret, ca: other.cert })
      const plain = new RemoteGuardedFetcher({
        address: fetcher.address.replace('https:', 'http:'),
        secret: fetcher.secret
      })

      await expect(trusting.send(step('https://news.example/rss'))).resolves.toMatchObject({ body: 'from tls' })
      await expect(mistrusting.send(step('https://news.example/rss'))).rejects.toBeInstanceOf(TransportUnavailable)
      await expect(plain.ready()).rejects.toBeInstanceOf(TransportUnavailable)
    } finally {
      await fetcher.stop()
      certificate.remove()
      other.remove()
    }
  })
})
