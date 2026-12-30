import { createHash, timingSafeEqual, X509Certificate } from 'node:crypto'
import { createServer as createHttpServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import type { Logger } from '@quaerentor/kernel'
import { DATA_REQUEST_LIMITS, DATA_REQUEST_REFUSAL, HTTPS_PROTOCOL, hostOf } from '../../domain/data-request.js'
import { HEADERS_THAT_LEAVE } from '../../domain/fetching-servers.js'
import { DataRequestFailed, DataRequestRefused, type GuardedFetcher } from '../../application/guarded-fetcher.js'
import {
  FETCHER_PATHS,
  MAX_STEP_BYTES,
  NONCE,
  proofOf,
  proofTokenOf,
  stepOf,
  type WireProof,
  type WireResult
} from './fetcher-protocol.js'

export interface FetcherServerOptions {
  /** The one secret that a caller must know: the only thing the server holds of the service. */
  readonly secret: string
  /** The guards of addresses, of size and of time, which the server applies itself (it is the one that resolves the name). */
  readonly guarded: GuardedFetcher
  readonly log: Logger
  /** The most steps on their way at once: above it a caller is told that the server is full, and asks another. */
  readonly maxAtOnce: number
  /** Its certificate and key, where the server is not on the network of the compose file. */
  readonly tls?: { readonly cert: string; readonly key: string }
}

const digestOf = (text: string): Buffer => createHash('sha256').update(text).digest()

/** The nonce of a call to the proof path, or nothing when the call is to another path. */
function proofNonceOf(url: string | undefined): string | undefined {
  if (url === undefined || !url.startsWith(`${FETCHER_PATHS.proof}?nonce=`)) return undefined
  const nonce = url.slice(`${FETCHER_PATHS.proof}?nonce=`.length)
  return NONCE.test(nonce) ? nonce : undefined
}

/**
 * The fetching server (record 0015, 28.4): a small process of its own that takes one step of a guarded request, fetches it and answers. It has no database,
 * no Redis, no queue and no key of the service: only the secret that its callers prove themselves with, which every path asks for first, so that a caller
 * without it learns nothing, not even what the server is. It fetches only HTTPS addresses, by GET, with the headers that hold no secret, and what it logs
 * is the host, the outcome and the time: never an address with its query and never a header.
 */
export class FetcherServer {
  private readonly secretDigest: Buffer
  private readonly proofDigest: Buffer
  /** The fingerprint of the certificate that the server is reached by, which its proof is bound to; none where it holds none. */
  private readonly fingerprint: string | undefined
  private inFlight = 0

  constructor(private readonly options: FetcherServerOptions) {
    this.secretDigest = digestOf(options.secret)
    this.proofDigest = digestOf(proofTokenOf(options.secret))
    this.fingerprint = options.tls === undefined ? undefined : new X509Certificate(options.tls.cert).fingerprint256
  }

  /** The server, not yet listening; the caller gives it its port and its address. */
  create(): Server {
    const handler = (request: IncomingMessage, response: ServerResponse): void => {
      void this.handle(request, response)
    }
    const { tls } = this.options
    const server = tls === undefined ? createHttpServer(handler) : createHttpsServer(tls, handler)
    server.headersTimeout = 10_000
    server.requestTimeout = 15_000
    return server
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      const proof = request.method === 'GET' ? proofNonceOf(request.url) : undefined
      if (proof !== undefined) {
        // The first check of a certificate: a caller that does not trust it yet proves the secret without sending it (28.10)
        request.resume()
        if (this.bearerMatches(request, this.proofDigest)) this.proveTo(response, proof)
        else {
          this.options.log.warn(
            { from: request.socket.remoteAddress },
            'A call that did not know the secret was refused'
          )
          this.send(response, 401)
        }
      } else if (!this.knowsSecret(request)) {
        this.options.log.warn({ from: request.socket.remoteAddress }, 'A call that did not know the secret was refused')
        request.resume()
        this.send(response, 401)
      } else if (request.method === 'GET' && request.url === FETCHER_PATHS.ready) {
        this.send(response, 200, { status: 'ok' })
      } else if (request.method === 'POST' && request.url === FETCHER_PATHS.step) {
        await this.step(request, response)
      } else {
        request.resume()
        this.send(response, 404)
      }
    } catch (error) {
      this.options.log.error(
        { err: { name: error instanceof Error ? error.name : 'Error' } },
        'A call failed in the server'
      )
      if (!response.headersSent) this.send(response, 500)
    }
  }

  private knowsSecret(request: IncomingMessage): boolean {
    return this.bearerMatches(request, this.secretDigest)
  }

  private bearerMatches(request: IncomingMessage, digest: Buffer): boolean {
    const header = request.headers.authorization ?? ''
    return header.startsWith('Bearer ') && timingSafeEqual(digestOf(header.slice('Bearer '.length)), digest)
  }

  /** The proof of a nonce, bound to the certificate that this server is reached by. */
  private proveTo(response: ServerResponse, nonce: string): void {
    const body: WireProof = {
      proof: proofOf(this.options.secret, nonce, this.fingerprint ?? ''),
      bound: this.fingerprint !== undefined
    }
    this.send(response, 200, body)
  }

  private async step(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const text = await this.bodyOf(request)
    if (text === undefined) {
      this.send(response, 413)
      return
    }
    const wire = stepOf(text)
    if (wire?.method !== 'GET' || wire.body !== undefined) {
      this.send(response, 400)
      return
    }
    if (this.inFlight >= this.options.maxAtOnce) {
      this.send(response, 503)
      return
    }
    this.inFlight += 1
    const began = Date.now()
    const gone = new AbortController()
    // A step is on its way until its answer has left, not until it is fetched: the answer is held in memory meanwhile
    let released = false
    const release = (): void => {
      if (!released) {
        released = true
        this.inFlight -= 1
      }
    }
    response.once('close', () => {
      gone.abort()
      release()
    })
    let outcome: Awaited<ReturnType<FetcherServer['fetch']>>
    try {
      outcome = await this.fetch(
        wire,
        AbortSignal.any([gone.signal, AbortSignal.timeout(DATA_REQUEST_LIMITS.timeoutMs)])
      )
    } catch (error) {
      release()
      throw error
    }
    this.options.log.debug(
      { host: outcome.host, outcome: outcome.result.result, ms: Date.now() - began },
      'A step was fetched'
    )
    this.send(response, 200, outcome.result)
  }

  private async fetch(
    wire: NonNullable<ReturnType<typeof stepOf>>,
    signal: AbortSignal
  ): Promise<{ result: WireResult; host: string }> {
    const url = URL.parse(wire.url)
    if (url === null) return { host: '', result: { result: 'failed', reason: 'the address cannot be read' } }
    const host = hostOf(url)
    const refused = (refusal: DataRequestRefused['refusal']): { result: WireResult; host: string } => ({
      host,
      result: { result: 'refused', refusal, host }
    })
    if (url.protocol !== HTTPS_PROTOCOL) return refused(DATA_REQUEST_REFUSAL.NotHttps)
    if (url.username !== '' || url.password !== '') return refused(DATA_REQUEST_REFUSAL.ForbiddenAddress)
    const headers = Object.fromEntries(
      Object.entries(wire.headers).filter(([name]) => HEADERS_THAT_LEAVE.has(name.toLowerCase()))
    )
    try {
      const answer = await this.options.guarded.send({
        method: 'GET',
        url,
        headers,
        signal,
        maxAnswerBytes: Math.min(
          wire.maxAnswerBytes ?? DATA_REQUEST_LIMITS.maxAnswerBytes,
          DATA_REQUEST_LIMITS.maxFeedBytes
        )
      })
      return { host, result: { result: 'answer', answer } }
    } catch (error) {
      if (error instanceof DataRequestRefused) return refused(error.refusal)
      if (error instanceof DataRequestFailed) {
        return {
          host,
          result: {
            result: 'failed',
            reason: error.reason,
            ...(error.status !== undefined && { status: error.status }),
            ...(error.retryAfterMs !== undefined && { retryAfterMs: error.retryAfterMs })
          }
        }
      }
      return { host, result: { result: 'failed', reason: `${host}: the step could not be fetched` } }
    }
  }

  /** The body of a request, or nothing when it is longer than a step ever is. */
  private async bodyOf(request: IncomingMessage): Promise<string | undefined> {
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of request as AsyncIterable<Buffer>) {
      size += chunk.length
      if (size > MAX_STEP_BYTES) return undefined
      chunks.push(chunk)
    }
    return Buffer.concat(chunks).toString('utf8')
  }

  private send(response: ServerResponse, status: number, body?: unknown): void {
    if (body === undefined) {
      response.writeHead(status).end()
    } else {
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    }
  }
}
