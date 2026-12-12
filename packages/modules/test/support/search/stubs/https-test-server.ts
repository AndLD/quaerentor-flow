import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createServer, type Server } from 'node:https'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** The name the test server answers for; the tests' resolver maps it to the loopback address. */
export const TEST_HOST = 'data.test'

export type Handler = (request: IncomingMessage, response: ServerResponse) => void

/**
 * A local HTTPS server for the data requests, with a certificate made for the test by `openssl` (a key and a self-signed certificate for
 * `data.test` in a folder of its own, removed at the stop): nothing secret is kept in the repository.
 */
export class HttpsTestServer {
  private server: Server | undefined
  private folder = ''
  private handler: Handler = (_request, response) => {
    response.writeHead(404).end()
  }
  /** The certificate, which the fetcher of the test trusts. */
  ca = ''

  async start(): Promise<void> {
    this.folder = mkdtempSync(join(tmpdir(), 'data-requests-'))
    const key = join(this.folder, 'key.pem')
    const cert = join(this.folder, 'cert.pem')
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
        `/CN=${TEST_HOST}`,
        '-addext',
        `subjectAltName=DNS:${TEST_HOST},DNS:other.${TEST_HOST}`,
        '-keyout',
        key,
        '-out',
        cert
      ],
      { stdio: 'ignore' }
    )
    this.ca = readFileSync(cert, 'utf8')
    this.server = createServer({ key: readFileSync(key), cert: this.ca }, (request, response) => {
      this.handler(request, response)
    })
    await new Promise<void>((resolve) => this.server?.listen(0, '127.0.0.1', resolve))
  }

  /** What the server answers next. */
  answer(handler: Handler): void {
    this.handler = handler
  }

  get port(): number {
    return (this.server?.address() as AddressInfo).port
  }

  /** An address of the server under the test's name. */
  url(path: string, host = TEST_HOST): string {
    return `https://${host}:${String(this.port)}${path}`
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.server?.closeAllConnections()
      this.server?.close(() => {
        resolve()
      })
    })
    rmSync(this.folder, { recursive: true, force: true })
  }
}
