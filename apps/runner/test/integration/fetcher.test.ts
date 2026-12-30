import { execFileSync } from 'node:child_process'
import type { Server } from 'node:http'
import { createServer } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readEnvironment } from '@quaerentor/kernel'
import { RemoteGuardedFetcher } from '@quaerentor/modules/fetcher'
import { isFetcherReady, startFetcher } from '../../src/create-fetcher.js'
import { fetcherEnvironmentSchema } from '../../src/fetcher-environment.js'

const SECRET = 'a-secret-that-is-long-enough-to-be-one'
const silent = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

describe('the fetching server as its process starts it', () => {
  const servers: Server[] = []
  let folder = ''

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'fetcher-main-'))
  })

  afterAll(async () => {
    await Promise.all(
      servers.map(
        (server) =>
          new Promise<void>((resolve) => {
            server.closeAllConnections()
            server.close(() => {
              resolve()
            })
          })
      )
    )
    rmSync(folder, { recursive: true, force: true })
  })

  const start = async (
    extra: Record<string, string> = {}
  ): Promise<ReturnType<typeof readEnvironment<typeof fetcherEnvironmentSchema>>> => {
    const environment = readEnvironment(fetcherEnvironmentSchema, {
      FETCHER_SECRET: SECRET,
      FETCHER_PORT: '0',
      FETCHER_HOST: '127.0.0.1',
      ...extra
    })
    const server = await startFetcher(environment, silent)
    servers.push(server)
    return { ...environment, FETCHER_PORT: (server.address() as AddressInfo).port }
  }

  it('answers the health check of its container with its own secret, and answers it no other way', async () => {
    const environment = await start()

    expect(await isFetcherReady(environment)).toBe(true)
    expect(await isFetcherReady({ ...environment, FETCHER_SECRET: `${SECRET}x` })).toBe(false)
    await expect(
      new RemoteGuardedFetcher({
        address: `http://localhost:${String(environment.FETCHER_PORT)}`,
        secret: SECRET
      }).ready()
    ).resolves.toBeUndefined()
  })

  it('is not ready when nothing listens at its port', async () => {
    const environment = await start()
    const [server] = servers.splice(-1)
    await new Promise<void>((resolve) => {
      server?.close(() => {
        resolve()
      })
    })

    expect(await isFetcherReady(environment)).toBe(false)
  })

  it('speaks TLS with the certificate and the key it is given', async () => {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
        '-keyout',
        join(folder, 'key.pem'),
        '-out',
        join(folder, 'cert.pem')
      ],
      { stdio: 'ignore' }
    )
    const environment = await start({
      FETCHER_TLS_CERT_FILE: join(folder, 'cert.pem'),
      FETCHER_TLS_KEY_FILE: join(folder, 'key.pem')
    })

    expect(await isFetcherReady(environment)).toBe(true)
    expect(
      await isFetcherReady({ ...environment, FETCHER_TLS_CERT_FILE: undefined, FETCHER_TLS_KEY_FILE: undefined })
    ).toBe(false)
  })

  it('is not ready when it answers nothing in the time of the check', async () => {
    const silent = createServer(() => undefined)
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve))
    try {
      const environment = readEnvironment(fetcherEnvironmentSchema, {
        FETCHER_SECRET: SECRET,
        FETCHER_PORT: String((silent.address() as AddressInfo).port)
      })

      expect(await isFetcherReady(environment)).toBe(false)
    } finally {
      silent.close()
    }
  })

  it('does not start where its port is taken', async () => {
    const environment = await start()

    await expect(
      startFetcher(
        readEnvironment(fetcherEnvironmentSchema, {
          FETCHER_SECRET: SECRET,
          FETCHER_HOST: '127.0.0.1',
          FETCHER_PORT: String(environment.FETCHER_PORT)
        }),
        silent
      )
    ).rejects.toThrow(/EADDRINUSE/)
  })
})
