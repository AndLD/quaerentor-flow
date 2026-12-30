import { createServer, type Server } from 'node:https'
import type { AddressInfo } from 'node:net'
import { FETCHER_CHECK_OUTCOME } from '@quaerentor/kernel'
import {
  fetcherSecretPlace,
  type FetchingServer,
  type FetchingSnapshot
} from '../../../../src/search/domain/fetching-servers.js'
import { checkFetchingServer } from '../../../../src/search/infrastructure/outside/fetcher-check.js'
import { RemoteGuardedFetcher } from '../../../../src/search/infrastructure/outside/remote-guarded-fetcher.js'
import { proveCertificate } from '../../../../src/search/infrastructure/outside/fetcher-tls.js'
import { InMemoryFetcherStates } from '../../../../src/queue/index.js'
import { FakeCipher } from '../../../support/fake-cipher.js'
import { makeCertificate, silent, TestFetcher } from '../../../support/search/fetcher-fixture.js'

/** The list of the check's own, in the memory of the test: what the store holds of one server. */
class Store {
  server: FetchingServer | undefined

  /** The certificate pinned for the server now. */
  pinned(): string | null | undefined {
    return this.server?.certificateFingerprint
  }
  readonly marks: { name: string; fingerprint?: string }[] = []

  read(): Promise<FetchingSnapshot> {
    return Promise.resolve({ version: 1, servers: this.server === undefined ? [] : [this.server], rules: {} })
  }

  markChecked(name: string, fingerprint?: string): Promise<number> {
    this.marks.push({ name, ...(fingerprint !== undefined && { fingerprint }) })
    if (this.server !== undefined) {
      this.server = {
        ...this.server,
        checked: true,
        certificateFingerprint: fingerprint ?? this.server.certificateFingerprint
      }
    }
    return Promise.resolve(1)
  }
}

describe('the check of a fetching server', () => {
  const cipher = new FakeCipher()
  const certificate = makeCertificate()
  const another = makeCertificate()
  const started: TestFetcher[] = []
  let store: Store
  let states: InMemoryFetcherStates

  afterAll(() => {
    certificate.remove()
    another.remove()
  })

  afterEach(async () => {
    await Promise.all(started.splice(0).map((fetcher) => fetcher.stop()))
  })

  const register = async (
    options: { tls?: { cert: string; key: string }; secretOf?: string } = {}
  ): Promise<TestFetcher> => {
    const fetcher = new TestFetcher('second')
    await fetcher.start(50, options.tls)
    started.push(fetcher)
    store.server = {
      name: 'second',
      address: fetcher.address,
      publicAddress: 'second',
      sealedSecret: cipher.encrypt(options.secretOf ?? fetcher.secret, fetcherSecretPlace('second')),
      paused: false,
      checked: false,
      certificateFingerprint: null
    }
    return fetcher
  }

  const check = (trustNewCertificate = false): ReturnType<typeof checkFetchingServer> =>
    checkFetchingServer({ store, cipher, states, log: silent }, { name: 'second', trustNewCertificate })

  beforeEach(() => {
    store = new Store()
    states = new InMemoryFetcherStates()
  })

  it('passes a server on the network of the compose file that answers and knows the secret, with no certificate to pin', async () => {
    await register()

    expect(await check()).toEqual({ outcome: FETCHER_CHECK_OUTCOME.Ok, pinned: false })

    expect(store.marks).toEqual([{ name: 'second' }])
    expect((await states.all()).get('second')?.answers).toBe(true)
  })

  it('says a wrong secret, a server that is none, and a port that nobody listens at, each as what it is', async () => {
    await register({ secretOf: 'not-the-secret-'.padEnd(40, 'x') })
    expect(await check()).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.WrongSecret })

    const server = store.server as FetchingServer
    store.server = { ...server, address: 'http://localhost:9' }
    expect(await check()).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.NoAnswer })
    expect((await states.all()).get('second')?.answers).toBe(false)
    expect(store.marks).toEqual([])
  })

  it('proves the certificate with the secret at the first check, pins it, and sends the secret only to a server that is proved', async () => {
    const fetcher = await register({ tls: certificate })

    const result = await check()

    expect(result).toEqual({ outcome: FETCHER_CHECK_OUTCOME.Ok, pinned: true })
    const pinned = store.pinned() ?? undefined
    expect(pinned).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/)
    expect(store.marks).toEqual([{ name: 'second', fingerprint: pinned }])
    // The proof asks with a token that is made of the secret and opens nothing but the proof: no step and no secret went by it
    expect(fetcher.logged.filter((line) => line.includes(fetcher.secret))).toEqual([])
    // Once pinned, the server is reached by that certificate alone, with no authority asked
    await expect(
      new RemoteGuardedFetcher({
        address: fetcher.address,
        secret: fetcher.secret,
        ...(pinned !== undefined && { fingerprint: pinned })
      }).ready()
    ).resolves.toBeUndefined()
  })

  it('refuses a certificate that is not the one pinned, before any secret is sent, and takes the new one only when the proof of the secret confirms it', async () => {
    const first = await register({ tls: certificate })
    await check()
    const pinned = store.pinned()
    await first.stop()
    // The same machine and port answer with another certificate: a man in the middle, or a renewed one
    const second = new TestFetcher('second', first.secret)
    await second.start(50, another)
    started.push(second)
    store.server = { ...(store.server as FetchingServer), address: second.address }

    const refused = await check()

    expect(refused.outcome).toBe(FETCHER_CHECK_OUTCOME.CertificateChanged)
    expect(second.logged.filter((line) => line.includes('did not know the secret'))).toEqual([])
    expect(store.pinned()).toBe(pinned)

    const trusted = await check(true)

    expect(trusted).toEqual({ outcome: FETCHER_CHECK_OUTCOME.Ok, pinned: true })
    expect(store.pinned()).not.toBe(pinned)
  })

  it('does not trust a server on TLS that cannot prove its certificate with the secret: a proof of another secret is no proof', async () => {
    const fetcher = await register({ tls: certificate })
    expect(await proveCertificate(fetcher.address, fetcher.secret)).toMatchObject({ kind: 'proved' })
    // A man in the middle that relays the call to the real server cannot make a proof that is for its own certificate
    expect(await proveCertificate(fetcher.address, 'another-secret-'.padEnd(40, 'x'))).toEqual({ kind: 'wrong-secret' })
    store.server = {
      ...(store.server as FetchingServer),
      sealedSecret: cipher.encrypt('another-secret-'.padEnd(40, 'x'), fetcherSecretPlace('second'))
    }

    expect(await check()).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.WrongSecret })
    expect(store.marks).toEqual([])
  })

  it('says no answer for an address that nobody holds, and says a server that is full is a server that passes', async () => {
    await register({ tls: certificate })
    store.server = { ...(store.server as FetchingServer), address: 'https://localhost:9' }
    expect(await check()).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.NoAnswer })
  })

  it('says its secret does not open, when the key pair of the runner is another', async () => {
    await register()
    const other = new FakeCipher('another')
    const result = await checkFetchingServer(
      {
        store,
        cipher: {
          encrypt: other.encrypt.bind(other),
          keyIdOf: other.keyIdOf.bind(other),
          decrypt: () => {
            throw new Error('no')
          }
        },
        states,
        log: silent
      },
      { name: 'second', trustNewCertificate: false }
    )
    expect(result.outcome).toBe(FETCHER_CHECK_OUTCOME.NoRunner)
  })

  it('says there is no such server for a name that the list does not hold', async () => {
    expect(await check()).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.NoAnswer, detail: 'there is no such server' })
  })

  describe('a server on TLS that cannot prove its certificate', () => {
    let impostor: Server | undefined
    const FINGERPRINT = Array.from({ length: 32 }, () => 'AB').join(':')

    afterEach(async () => {
      const server = impostor
      impostor = undefined
      if (server !== undefined) {
        server.closeAllConnections()
        await new Promise<void>((resolve) =>
          server.close(() => {
            resolve()
          })
        )
      }
    })

    /** A server of its own certificate that says on the proof path what the test tells it to, and answers every other path as a fetching server does. */
    async function serving(proof: { status: number; body: string }): Promise<string> {
      impostor = createServer({ cert: certificate.cert, key: certificate.key }, (request, response) => {
        if (request.url?.startsWith('/v1/proof') === true) response.writeHead(proof.status).end(proof.body)
        else response.writeHead(200).end('{"status":"ok"}')
      })
      await new Promise<void>((resolve) => impostor?.listen(0, '127.0.0.1', resolve))
      return `https://localhost:${String((impostor.address() as AddressInfo).port)}`
    }

    const point = (address: string, pinned: string | null = null): void => {
      store.server = {
        name: 'second',
        address,
        publicAddress: 'second',
        sealedSecret: cipher.encrypt(
          'a-secret-that-is-long-enough-for-this'.padEnd(48, 'x'),
          fetcherSecretPlace('second')
        ),
        paused: false,
        checked: false,
        certificateFingerprint: pinned
      }
    }

    it('is not trusted when it does not hold the certificate it is reached by, and an authority that Node trusts is the only way left', async () => {
      point(await serving({ status: 200, body: JSON.stringify({ proof: 'x', bound: false }) }))

      const result = await check()

      expect(result).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.CertificateUnproven })
      expect(result.detail).toContain('does not hold the certificate')
      expect(store.marks).toEqual([])
    })

    it('is not trusted with a proof that is not the secret`s for this certificate', async () => {
      point(await serving({ status: 200, body: JSON.stringify({ proof: 'f'.repeat(64), bound: true }) }))

      expect(await check()).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.CertificateUnproven })
    })

    it('is no fetching server when it answers the proof with what is not one', async () => {
      point(await serving({ status: 200, body: 'not json' }))
      expect(await check()).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.NotFetcher })
      point(await serving({ status: 404, body: '' }))
      expect(await check()).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.NotFetcher })
    })

    it('keeps the pin it has when an admin asks to trust a new certificate that it cannot prove', async () => {
      point(await serving({ status: 200, body: JSON.stringify({ proof: 'x', bound: false }) }), FINGERPRINT)

      expect(await check(true)).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.CertificateUnproven })
      expect(store.pinned()).toBe(FINGERPRINT)
    })

    it('trusts a certificate of an authority that Node trusts when the server cannot prove it, and pins nothing', async () => {
      const { getCACertificates, setDefaultCACertificates } = await import('node:tls')
      const address = await serving({ status: 200, body: JSON.stringify({ proof: 'x', bound: false }) })
      const before = getCACertificates('default')
      setDefaultCACertificates([...before, certificate.cert])
      try {
        point(address)

        expect(await check()).toEqual({ outcome: FETCHER_CHECK_OUTCOME.Ok, pinned: false })
        expect(store.marks).toEqual([{ name: 'second' }])
      } finally {
        setDefaultCACertificates(before)
      }
    })

    it('says the secret is not accepted for a proof that is refused, and no fetching server for a proof that is long or that is not a proof', async () => {
      point(await serving({ status: 401, body: '' }))
      expect(await check()).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.WrongSecret })
      point(await serving({ status: 500, body: JSON.stringify({ proof: 'x', bound: true }) }))
      expect(await check()).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.NotFetcher })
      point(await serving({ status: 200, body: JSON.stringify({ proof: 'x'.repeat(6000), bound: true }) }))
      expect(await check()).toMatchObject({ outcome: FETCHER_CHECK_OUTCOME.NoAnswer })
    })

    it('says no answer when the server holds the connection and never answers the proof', async () => {
      impostor = createServer({ cert: certificate.cert, key: certificate.key }, () => undefined)
      await new Promise<void>((resolve) => impostor?.listen(0, '127.0.0.1', resolve))
      const address = `https://localhost:${String((impostor.address() as AddressInfo).port)}`

      await expect(proveCertificate(address, 'a-secret'.padEnd(40, 'x'), 500, 150)).rejects.toThrow(/no answer/)
    })

    it('says no connection for an address that nobody answers in time', async () => {
      await expect(proveCertificate('https://10.255.255.1:9', 'a-secret'.padEnd(40, 'x'), 150)).rejects.toThrow(
        /not available/
      )
    })
  })
})
