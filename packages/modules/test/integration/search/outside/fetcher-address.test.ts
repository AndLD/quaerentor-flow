import { X509Certificate } from 'node:crypto'
import { Socket } from 'node:net'
import { createServer, type Server } from 'node:http'
import { createServer as createSecureServer } from 'node:https'
import type { AddressInfo, LookupFunction } from 'node:net'
import { FETCHER_CHECK_OUTCOME } from '@quaerentor/kernel'
import type { AddressProblem } from '../../../../src/search/domain/fetching-servers.js'
import { TransportUnavailable, UNAVAILABLE } from '../../../../src/search/application/outside-transport.js'
import { DataRequestRefused, type DataRequestStep } from '../../../../src/search/application/guarded-fetcher.js'
import { fetcherSecretPlace, type FetchingServer } from '../../../../src/search/domain/fetching-servers.js'
import type { ConnectionGuard } from '../../../../src/search/infrastructure/outside/fetcher-address.js'
import { checkFetchingServer } from '../../../../src/search/infrastructure/outside/fetcher-check.js'
import { connectJudged, proveCertificate } from '../../../../src/search/infrastructure/outside/fetcher-tls.js'
import { RemoteGuardedFetcher } from '../../../../src/search/infrastructure/outside/remote-guarded-fetcher.js'
import { InMemoryFetcherStates } from '../../../../src/queue/index.js'
import { FakeCipher } from '../../../support/fake-cipher.js'
import { makeCertificate, silent, TestFetcher } from '../../../support/search/fetcher-fixture.js'

const SECRET = 'a-secret-that-is-long-enough-for-this'.padEnd(48, 'x')
const NAME = 'fetcher.example'

const step = (): DataRequestStep => ({
  method: 'GET',
  url: new URL('https://news.example/rss'),
  headers: {},
  signal: AbortSignal.timeout(5000)
})

/** Resolves every name to the address that the test says, as a name that leads somewhere else after it was added does. */
const leadingTo =
  (address: string): LookupFunction =>
  (_host, options, callback) => {
    const family = address.includes(':') ? 6 : 4
    // With a family tried in turn, Node asks for all the addresses at once
    if ((options as { all?: boolean }).all === true) {
      ;(callback as unknown as (error: null, all: { address: string; family: number }[]) => void)(null, [
        { address, family }
      ])
    } else {
      callback(null, address, family)
    }
  }

/** A guard that says what the test tells it to, one verdict for each connection, and remembers what it was asked. */
class Verdicts implements ConnectionGuard {
  readonly asked: { host: string; remote: string | undefined }[] = []

  constructor(private readonly verdicts: (AddressProblem | undefined)[]) {}

  problemOf(host: string, remote: string | undefined): Promise<AddressProblem | undefined> {
    this.asked.push({ host, remote })
    return Promise.resolve(this.verdicts.shift())
  }
}

/** A server that sees what comes to it: the connections that were made and the requests, with the headers, that were sent over them. */
class Spy {
  connections = 0
  readonly requests: { url: string; authorization: string | undefined }[] = []
  readonly server: Server

  constructor(
    secure?: { cert: string; key: string },
    private readonly host = '127.0.0.1'
  ) {
    const handler = (
      request: { url?: string; headers: { authorization?: string } },
      response: { writeHead(status: number): { end(text: string): void } }
    ): void => {
      this.requests.push({ url: request.url ?? '', authorization: request.headers.authorization })
      response.writeHead(200).end('{"status":"ok"}')
    }
    this.server = secure === undefined ? createServer(handler) : createSecureServer(secure, handler)
    this.server.on(secure === undefined ? 'connection' : 'secureConnection', () => {
      this.connections += 1
    })
  }

  async start(): Promise<number> {
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject)
      this.server.listen(0, this.host, resolve)
    })
    return (this.server.address() as AddressInfo).port
  }

  /** Whether any request reached the server with a secret in it. */
  get sawASecret(): boolean {
    return this.requests.some(({ authorization }) => authorization !== undefined)
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections()
    await new Promise<void>((resolve) => {
      this.server.close(() => {
        resolve()
      })
    })
  }
}

describe('a fetching server whose name leads to the machine itself after it was added', () => {
  const spies: Spy[] = []
  const spy = async (host?: string, secure?: { cert: string; key: string }): Promise<{ spy: Spy; port: number }> => {
    const made = new Spy(secure, host)
    const port = await made.start()
    spies.push(made)
    return { spy: made, port }
  }
  const certificate = makeCertificate()

  afterEach(async () => {
    await Promise.all(spies.splice(0).map((each) => each.stop()))
  })
  afterAll(() => {
    certificate.remove()
  })

  const refused = async (call: Promise<unknown>): Promise<TransportUnavailable> => {
    const error: unknown = await call.then(
      () => undefined,
      (caught: unknown) => caught
    )
    expect(error).toBeInstanceOf(TransportUnavailable)
    expect((error as TransportUnavailable).kind).toBe(UNAVAILABLE.Address)
    return error as TransportUnavailable
  }

  it.each([
    ['IPv4', '127.0.0.1', '127.0.0.1'],
    ['IPv6', '::1', '::1'],
    ['an IPv4 address written in IPv6', '::ffff:127.0.0.1', '::']
  ])(
    'sends no secret over a connection that reached the machine by %s, for a request and for the check',
    async (_way, reached, listensAt) => {
      let target: { spy: Spy; port: number }
      try {
        target = await spy(listensAt)
      } catch {
        // This machine has no IPv6 to listen at
        return
      }
      const client = new RemoteGuardedFetcher({
        address: `http://${NAME}:${String(target.port)}`,
        secret: SECRET,
        lookup: leadingTo(reached)
      })

      const request = await refused(client.send(step()))
      await refused(client.ready())

      expect(request.reason).toContain('this machine')
      expect(target.spy.requests).toEqual([])
      expect(target.spy.sawASecret).toBe(false)
    }
  )

  it('sends no secret over TLS either, for a certificate that was pinned and for the first proof of one', async () => {
    const { spy: target, port } = await spy('127.0.0.1', certificate)
    const address = `https://${NAME}:${String(port)}`
    const pinned = new RemoteGuardedFetcher({
      address,
      secret: SECRET,
      fingerprint: 'AA:BB',
      lookup: leadingTo('127.0.0.1')
    })
    const authority = new RemoteGuardedFetcher({ address, secret: SECRET, lookup: leadingTo('127.0.0.1') })

    await refused(pinned.send(step()))
    await refused(authority.ready())

    expect(target.requests).toEqual([])
    expect(target.sawASecret).toBe(false)
  })

  it('judges the first proof of a certificate too, before the token made of the secret is sent', async () => {
    const { spy: target, port } = await spy('127.0.0.1', certificate)
    const guard = new Verdicts(['address-machine'])

    await refused(proveCertificate(`https://127.0.0.1:${String(port)}`, SECRET, undefined, undefined, guard))

    expect(guard.asked).toEqual([{ host: '127.0.0.1', remote: '127.0.0.1' }])
    expect(target.requests).toEqual([])
  })

  it('refuses what a name resolves to that is a service of the main server, with its reason', async () => {
    const { spy: target, port } = await spy()
    const client = new RemoteGuardedFetcher({
      address: `http://${NAME}:${String(port)}`,
      secret: SECRET,
      guard: new Verdicts(['address-main']),
      lookup: leadingTo('127.0.0.1')
    })

    const error = await refused(client.ready())

    expect(error.reason).toContain('a service of the main server')
    expect(target.requests).toEqual([])
  })

  it('goes on with a server that was good and is no more: it answers while its name leads to a good address, and is out the first time that it does not', async () => {
    const { spy: target, port } = await spy()
    // The first connection reached a good address, the second reached the machine
    const guard = new Verdicts([undefined, 'address-machine', undefined])
    const client = new RemoteGuardedFetcher({
      address: `http://${NAME}:${String(port)}`,
      secret: SECRET,
      guard,
      lookup: leadingTo('127.0.0.1')
    })

    await expect(client.ready()).resolves.toBeUndefined()
    await refused(client.ready())
    await expect(client.ready()).resolves.toBeUndefined()

    // The two that were let through reached the server, with the secret, and the one that was not did not
    expect(target.requests.map(({ authorization }) => authorization)).toEqual([`Bearer ${SECRET}`, `Bearer ${SECRET}`])
  })

  it('waits for the verdict before it sends anything, even when the verdict takes long, on TLS too', async () => {
    for (const secure of [undefined, certificate]) {
      const { spy: target, port } = await spy('127.0.0.1', secure)
      const slow: ConnectionGuard = {
        problemOf: async () => {
          await new Promise((resolve) => setTimeout(resolve, 300))
          // Nothing has been sent in all that time
          expect(target.requests).toEqual([])
          return undefined
        }
      }
      const client = new RemoteGuardedFetcher({
        address: `${secure === undefined ? 'http' : 'https'}://${NAME}:${String(port)}`,
        secret: SECRET,
        guard: slow,
        lookup: leadingTo('127.0.0.1'),
        ...(secure !== undefined && { fingerprint: new X509Certificate(secure.cert).fingerprint256 })
      })

      await expect(client.ready()).resolves.toBeUndefined()
      expect(target.requests).toHaveLength(1)
    }
  })

  it('is not available, and does not hang, when the peer closes the connection while the verdict is still being made', async () => {
    const { spy: target, port } = await spy()
    target.server.on('connection', (socket) => {
      socket.end()
    })
    const slow: ConnectionGuard = {
      problemOf: () =>
        new Promise((resolve) =>
          setTimeout(() => {
            resolve(undefined)
          }, 400)
        )
    }
    const client = new RemoteGuardedFetcher({
      address: `http://${NAME}:${String(port)}`,
      secret: SECRET,
      guard: slow,
      lookup: leadingTo('127.0.0.1')
    })
    // A signal that nobody aborts: a client that hung would not end by its own time limit, and the test would end by its own (30 s), so that "does not hang" is
    // proved by the end and not by a number of milliseconds of a loaded machine
    const error: unknown = await client.ready(new AbortController().signal).then(
      () => undefined,
      (caught: unknown) => caught
    )

    expect(error).toBeInstanceOf(TransportUnavailable)
    expect((error as TransportUnavailable).kind).toBe(UNAVAILABLE.Connection)
    expect(target.requests).toEqual([])
  })

  it('is refused, as an address that could not be judged, when the guard itself fails, and sends nothing', async () => {
    const { spy: target, port } = await spy()
    const failing: ConnectionGuard = { problemOf: () => Promise.reject(new Error('the resolver is down')) }
    const client = new RemoteGuardedFetcher({
      address: `http://${NAME}:${String(port)}`,
      secret: SECRET,
      guard: failing,
      lookup: leadingTo('127.0.0.1')
    })

    const error: unknown = await client.ready().then(
      () => undefined,
      (caught: unknown) => caught
    )

    expect(error).toBeInstanceOf(TransportUnavailable)
    expect((error as TransportUnavailable).kind).toBe(UNAVAILABLE.Address)
    expect(target.requests).toEqual([])
  })

  describe('with a socket that the system gives up on', () => {
    /** A socket that says that it has no remote address, as one whose peer is gone at once may. */
    class Nameless extends Socket {
      constructor() {
        super()
        Object.defineProperty(this, 'remoteAddress', { get: () => undefined })
      }
    }

    /** A socket that is gone once it is told to be, as one that its peer closed meanwhile is. */
    class Vanishing extends Socket {
      gone = false

      constructor() {
        super()
        // What the system says of the socket itself is read with the prototype's getter, the socket as its receiver
        Object.defineProperty(this, 'destroyed', {
          get: () => this.gone || Reflect.get(Socket.prototype, 'destroyed', this)
        })
      }
    }

    const opened = (make: () => Socket) => (target: { host: string; port: number; lookup?: LookupFunction }) =>
      make().connect({
        host: target.host,
        port: target.port,
        ...(target.lookup !== undefined && { lookup: target.lookup })
      })

    it('is no connection, and not a verdict about where it went, when the connected socket has no remote address', async () => {
      const { spy: target, port } = await spy()
      const asked: (string | undefined)[] = []
      const guard: ConnectionGuard = {
        problemOf: (_host, remote) => {
          asked.push(remote)
          return Promise.resolve(undefined)
        }
      }

      const error: unknown = await connectJudged(`http://${NAME}:${String(port)}`, undefined, {
        guard,
        lookup: leadingTo('127.0.0.1'),
        open: opened(() => new Nameless())
      }).then(
        () => undefined,
        (caught: unknown) => caught
      )

      expect(error).toBeInstanceOf(TransportUnavailable)
      expect((error as TransportUnavailable).kind).toBe(UNAVAILABLE.Connection)
      expect(asked).toEqual([])
      expect(target.requests).toEqual([])
    })

    it('is no connection when the socket is gone by the time that the verdict is good', async () => {
      const { port } = await spy()
      const socket = new Vanishing()
      const guard: ConnectionGuard = {
        problemOf: () => {
          socket.gone = true
          return Promise.resolve(undefined)
        }
      }

      const error: unknown = await connectJudged(`http://${NAME}:${String(port)}`, undefined, {
        guard,
        lookup: leadingTo('127.0.0.1'),
        open: opened(() => socket)
      }).then(
        () => undefined,
        (caught: unknown) => caught
      )

      expect(error).toBeInstanceOf(TransportUnavailable)
      expect((error as TransportUnavailable).kind).toBe(UNAVAILABLE.Connection)
    })
  })

  it('is a request out of time, and not a server that is down, when the request is given up while it is being connected', async () => {
    const { port } = await spy()
    const pending: ConnectionGuard = { problemOf: () => new Promise(() => undefined) }
    const client = new RemoteGuardedFetcher({
      address: `http://${NAME}:${String(port)}`,
      secret: SECRET,
      guard: pending,
      lookup: leadingTo('127.0.0.1')
    })

    await expect(client.send({ ...step(), signal: AbortSignal.timeout(100) })).rejects.toBeInstanceOf(
      DataRequestRefused
    )
  })

  it('makes one connection for a good server, which is judged by the one it sends over: never a second', async () => {
    const { spy: target, port } = await spy()
    const guard = new Verdicts([undefined, undefined, undefined])
    const client = new RemoteGuardedFetcher({
      address: `http://${NAME}:${String(port)}`,
      secret: SECRET,
      guard,
      lookup: leadingTo('127.0.0.1')
    })

    await client.ready()
    expect(target.connections).toBe(1)
    expect(guard.asked).toHaveLength(1)
    await client.ready()
    await client.ready()

    expect(target.connections).toBe(3)
    expect(guard.asked).toHaveLength(3)
  })

  it('judges a name with no dot, as the network of the compose file has, and lets a server by a plain address or on this machine be', async () => {
    const { spy: target, port } = await spy()
    for (const host of ['localhost', '127.0.0.1', 'fetcher.localhost']) {
      await expect(
        new RemoteGuardedFetcher({
          address: `http://${host}:${String(port)}`,
          secret: SECRET,
          lookup: leadingTo('127.0.0.1')
        }).ready()
      ).resolves.toBeUndefined()
    }
    await refused(
      new RemoteGuardedFetcher({
        address: `http://fetcher:${String(port)}`,
        secret: SECRET,
        lookup: leadingTo('127.0.0.1')
      }).ready()
    )

    expect(target.requests).toHaveLength(3)
  })
})

describe('the check of a fetching server whose name leads to the machine itself', () => {
  const cipher = new FakeCipher()
  const certificate = makeCertificate()
  const started: TestFetcher[] = []
  let states: InMemoryFetcherStates
  let marks: string[]
  let server: FetchingServer

  afterAll(() => {
    certificate.remove()
  })
  afterEach(async () => {
    await Promise.all(started.splice(0).map((fetcher) => fetcher.stop()))
  })
  beforeEach(() => {
    states = new InMemoryFetcherStates()
    marks = []
  })

  const point = async (tls?: { cert: string; key: string }): Promise<TestFetcher> => {
    const fetcher = new TestFetcher('second')
    await fetcher.start(50, tls)
    started.push(fetcher)
    server = {
      name: 'second',
      address: fetcher.address,
      publicAddress: 'second',
      sealedSecret: cipher.encrypt(fetcher.secret, fetcherSecretPlace('second')),
      paused: false,
      checked: false,
      certificateFingerprint: null
    }
    return fetcher
  }

  const check = (guard: ConnectionGuard): ReturnType<typeof checkFetchingServer> =>
    checkFetchingServer(
      {
        store: {
          read: () => Promise.resolve({ version: 1, servers: [server], rules: {} }),
          markChecked: (name) => {
            marks.push(name)
            return Promise.resolve(1)
          }
        },
        cipher,
        states,
        log: silent,
        guard
      },
      { name: 'second', trustNewCertificate: false }
    )

  it('says why, passes nothing, and sends no secret, at the first check of a server on the network of the compose file', async () => {
    const fetcher = await point()

    const result = await check(new Verdicts(['address-machine']))

    expect(result).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.AddressRefused })
    expect(result.detail).toContain('this machine')
    expect(marks).toEqual([])
    expect(fetcher.logged.filter((line) => line.includes(fetcher.secret))).toEqual([])
  })

  it('says why at the first check of a server on TLS, before its certificate is proved with the secret, and pins nothing', async () => {
    await point(certificate)

    const result = await check(new Verdicts(['address-machine']))

    expect(result).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.AddressRefused })
    expect(marks).toEqual([])
  })

  it('says why for a server whose certificate is pinned, and passes it again when its name leads to a good address', async () => {
    await point(certificate)
    const proved = await check(new Verdicts([undefined, undefined]))
    expect(proved).toEqual({ outcome: FETCHER_CHECK_OUTCOME.Ok, pinned: true })
    server = { ...server, certificateFingerprint: 'unused' }

    // Pinned, a certificate that is not the one is still its own reason; the address is judged first
    expect(await check(new Verdicts(['address-main']))).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.AddressRefused })
  })
})
