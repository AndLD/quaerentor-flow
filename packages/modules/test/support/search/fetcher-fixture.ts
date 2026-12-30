import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Server } from 'node:http'
import { DataRequests } from '../../../src/search/application/data-requests.js'
import {
  type DataRequestAnswer,
  type DataRequestStep,
  type GuardedFetcher
} from '../../../src/search/application/guarded-fetcher.js'
import { HtmlPageReader } from '../../../src/search/infrastructure/data-requests/html-page-reader.js'
import { FetcherServer } from '../../../src/search/infrastructure/outside/fetcher-server.js'
import type { RequestsOver } from '../../../src/search/infrastructure/outside/remote-transport.js'

const nothing = (): undefined => undefined
export const silent = { debug: nothing, info: nothing, warn: nothing, error: nothing }

/** What a guarded fetcher of the tests does with a step: answers by default with the name of its server. */
export type Behaviour = (step: DataRequestStep) => Promise<DataRequestAnswer>

/** The guarded request of the main server's own, or a fetching server's, over a fake that remembers each step it was given and when. */
export class RecordingGuard implements GuardedFetcher {
  readonly steps: { readonly url: string; readonly at: number }[] = []
  behave: Behaviour

  constructor(readonly name: string) {
    this.behave = () => Promise.resolve({ status: 200, contentType: 'text/xml', body: `from ${name}` })
  }

  send(step: DataRequestStep): Promise<DataRequestAnswer> {
    this.steps.push({ url: step.url.href, at: Date.now() })
    return this.behave(step)
  }
}

/** A real fetching server, on a port of this machine, over a guard that the test holds. */
export class TestFetcher {
  readonly guard: RecordingGuard
  readonly logged: string[] = []
  private server: Server | undefined
  private scheme = 'http'

  constructor(
    readonly name: string,
    readonly secret = `secret-of-${name}-`.padEnd(40, 'x'),
    guarded?: GuardedFetcher
  ) {
    this.guard = new RecordingGuard(name)
    this.guarded = guarded ?? this.guard
  }

  private readonly guarded: GuardedFetcher

  async start(maxAtOnce = 50, tls?: { cert: string; key: string }): Promise<void> {
    const sink =
      (level: string) =>
      (...parts: unknown[]) => {
        this.logged.push(`${level} ${JSON.stringify(parts)}`)
      }
    const log = { debug: sink('debug'), info: sink('info'), warn: sink('warn'), error: sink('error') }
    this.server = new FetcherServer({
      secret: this.secret,
      guarded: this.guarded,
      log,
      maxAtOnce,
      ...(tls !== undefined && { tls })
    }).create()
    this.scheme = tls === undefined ? 'http' : 'https'
    await new Promise<void>((resolve) => this.server?.listen(0, '127.0.0.1', resolve))
  }

  /** Where the main server asks it: a name with no dot, as the network of a compose file has. */
  get address(): string {
    return `${this.scheme}://localhost:${String((this.server?.address() as AddressInfo).port)}`
  }

  async stop(): Promise<void> {
    const server = this.server
    if (server === undefined) return
    this.server = undefined
    server.closeAllConnections()
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve()
      })
    })
  }
}

/** The main server's guarded request over any steps: no block list, no ledger. */
export const requestsOver: RequestsOver = (steps) =>
  new DataRequests(steps, { anyBlocked: () => Promise.resolve(false) }, new HtmlPageReader(), silent, {
    record: () => Promise.resolve()
  })

/** A self-signed certificate for `localhost`, made for a test by `openssl` in a folder of its own (nothing secret is kept in the repository): call `remove` at the end. */
export function makeCertificate(): { cert: string; key: string; remove: () => void } {
  const folder = mkdtempSync(join(tmpdir(), 'fetcher-'))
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
      '-addext',
      'subjectAltName=DNS:localhost,IP:127.0.0.1',
      '-keyout',
      join(folder, 'key.pem'),
      '-out',
      join(folder, 'cert.pem')
    ],
    { stdio: 'ignore' }
  )
  return {
    cert: readFileSync(join(folder, 'cert.pem'), 'utf8'),
    key: readFileSync(join(folder, 'key.pem'), 'utf8'),
    remove: () => {
      rmSync(folder, { recursive: true, force: true })
    }
  }
}
