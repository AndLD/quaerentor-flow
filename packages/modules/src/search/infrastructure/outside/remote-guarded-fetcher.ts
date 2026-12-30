import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { describeError } from '@quaerentor/kernel'
import { DATA_REQUEST_LIMITS, DATA_REQUEST_REFUSAL, hostOf } from '../../domain/data-request.js'
import {
  type DataRequestAnswer,
  DataRequestFailed,
  DataRequestRefused,
  type DataRequestStep,
  type GuardedFetcher
} from '../../application/guarded-fetcher.js'
import { TransportUnavailable, UNAVAILABLE } from '../../application/outside-transport.js'
import { connectPinned } from './fetcher-tls.js'
import { FETCHER_PATHS, resultOf, type WireStep } from './fetcher-protocol.js'

/** How long the main server waits to be connected to a fetching server: a machine that does not answer is left out and not waited for. */
const CONNECT_MS = 3000
/** The time of a step at the server, with what the way there and back may take. */
const STEP_MS = DATA_REQUEST_LIMITS.timeoutMs + 5000

export interface RemoteGuardedFetcherOptions {
  /** Where the fetching server is, on the network: its scheme, its host and its port. */
  readonly address: string
  /** The secret the server knows, opened. */
  readonly secret: string
  /** The authority of its certificate, where it is not a public one; with `fingerprint` none is asked. */
  readonly ca?: string
  /** The SHA-256 fingerprint of the certificate that the server proved with the secret at its first check (28.10): the only one trusted, and judged before anything is sent. */
  readonly fingerprint?: string
  /** How long to wait to be connected, and how long the server may take for a step: the tests shorten them. */
  readonly connectMs?: number
  readonly stepMs?: number
}

/** The codes of a TLS connection that refused a certificate that no authority vouches for. */
const CERTIFICATE_ERROR = /^(DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_|CERT_|ERR_TLS_CERT)/

/** The statuses of a fetching server that say it never fetched the step: it is not told the secret, it is full, or it is no fetching server. */
const NOT_FETCHED = new Set([401, 403, 404, 503])

/**
 * The adapter of `GuardedFetcher` that asks a fetching server (28.4): one step to the server, which applies the guards of addresses and of size and time where
 * it is, and answers with the site's answer or why it had none. The main server's own `DataRequests` goes on above it: the scheme and the block list are
 * checked here before a step is sent, each redirect is a step of its own, and a key never reaches the server.
 *
 * A step that could not be sent (no connection, a secret that is not accepted, a server that is full) throws `TransportUnavailable`: it was never fetched, and may be asked
 * of another server. A step that was sent and got no usable answer is a failed request, which no other server takes over.
 */
export class RemoteGuardedFetcher implements GuardedFetcher {
  constructor(private readonly options: RemoteGuardedFetcherOptions) {}

  async send(step: DataRequestStep): Promise<DataRequestAnswer> {
    const host = hostOf(step.url)
    const wire: WireStep = {
      method: step.method,
      url: step.url.href,
      headers: step.headers,
      ...(step.maxAnswerBytes !== undefined && { maxAnswerBytes: step.maxAnswerBytes })
    }
    const limit = (step.maxAnswerBytes ?? DATA_REQUEST_LIMITS.maxAnswerBytes) * 2 + 64 * 1024
    const answer = await this.call(FETCHER_PATHS.step, JSON.stringify(wire), step.signal, limit, host)
    const result = resultOf(answer)
    // Sent and answered with what is not understood: it may have been fetched, so it failed, and no other server takes it over
    if (result === undefined) throw new DataRequestFailed('the fetching server answered what is not understood')
    if (result.result === 'answer') return result.answer
    if (result.result === 'refused') throw new DataRequestRefused(result.refusal, result.host)
    throw new DataRequestFailed(result.reason, result.status, result.retryAfterMs)
  }

  /** Asks the server whether it answers, with the secret: the check of an admin's page (28.10) and the check of the container. Throws `TransportUnavailable` when it does not. */
  async ready(signal: AbortSignal = AbortSignal.timeout(CONNECT_MS + 2000)): Promise<void> {
    try {
      await this.call(FETCHER_PATHS.ready, undefined, signal, 1024, '')
    } catch (error) {
      if (error instanceof TransportUnavailable) throw error
      throw new TransportUnavailable(this.options.address, describeError(error))
    }
  }

  private async call(
    path: string,
    body: string | undefined,
    signal: AbortSignal,
    limit: number,
    host: string
  ): Promise<string> {
    const { address, fingerprint, connectMs } = this.options
    // A pinned certificate is judged by its fingerprint on a connection of its own, before anything is sent over it
    const pinned =
      fingerprint !== undefined && new URL(address).protocol === 'https:'
        ? await connectPinned(address, fingerprint, connectMs)
        : undefined
    try {
      return await this.callOver(path, body, signal, limit, host, pinned?.socket)
    } finally {
      pinned?.socket.destroy()
    }
  }

  private callOver(
    path: string,
    body: string | undefined,
    signal: AbortSignal,
    limit: number,
    host: string,
    socket: import('node:tls').TLSSocket | undefined
  ): Promise<string> {
    const { address, secret, ca, connectMs, stepMs } = this.options
    const url = new URL(path, address)
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest
    return new Promise<string>((resolve, reject) => {
      let connected = socket !== undefined
      const outgoing = send(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          authorization: `Bearer ${secret}`,
          ...(body !== undefined && {
            'content-type': 'application/json',
            'content-length': String(Buffer.byteLength(body))
          })
        },
        // A connection that was made and judged is used as it is, with no agent, which would make its own and ask an authority about the certificate
        ...(socket === undefined ? { agent: false } : { createConnection: () => socket }),
        signal,
        timeout: stepMs ?? STEP_MS,
        ...(ca !== undefined && { ca })
      })
      const connectTimer = setTimeout(() => {
        if (!connected) outgoing.destroy(Object.assign(new Error('no connection in time'), { code: 'ETIMEDOUT' }))
      }, connectMs ?? CONNECT_MS)
      const done = (): void => {
        clearTimeout(connectTimer)
      }
      outgoing.on('socket', (socket) => {
        // A TLS socket is connected once its certificate has been accepted, a plain one once it connects
        socket.once(url.protocol === 'https:' ? 'secureConnect' : 'connect', () => {
          connected = true
        })
      })
      outgoing.on('timeout', () => {
        outgoing.destroy(new Error('the fetching server did not answer in time'))
      })
      outgoing.on('error', (error: NodeJS.ErrnoException) => {
        done()
        if (signal.aborted) {
          reject(new DataRequestRefused(DATA_REQUEST_REFUSAL.Timeout, host))
        } else if (!connected) {
          reject(
            new TransportUnavailable(
              address,
              `no connection: ${error.message}`,
              false,
              CERTIFICATE_ERROR.test(error.code ?? '') ? UNAVAILABLE.Certificate : UNAVAILABLE.Connection
            )
          )
        } else {
          reject(new DataRequestFailed(`the fetching server did not answer: ${error.message}`))
        }
      })
      outgoing.on('response', (incoming) => {
        done()
        const status = incoming.statusCode as number
        if (NOT_FETCHED.has(status)) {
          incoming.resume()
          if (status === 503) reject(new TransportUnavailable(address, 'it is full', true, UNAVAILABLE.Full))
          else if (status === 404)
            reject(new TransportUnavailable(address, 'it is no fetching server', false, UNAVAILABLE.NotFetcher))
          else reject(new TransportUnavailable(address, 'it does not accept the secret', false, UNAVAILABLE.Secret))
          return
        }
        const chunks: Buffer[] = []
        let size = 0
        incoming.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > limit) {
            incoming.destroy()
            reject(new DataRequestRefused(DATA_REQUEST_REFUSAL.TooLarge, host))
          } else chunks.push(chunk)
        })
        incoming.on('error', (error: Error) => {
          reject(new DataRequestFailed(`the fetching server did not answer: ${error.message}`))
        })
        incoming.on('end', () => {
          if (status === 200) resolve(Buffer.concat(chunks).toString('utf8'))
          else reject(new DataRequestFailed(`the fetching server answered ${String(status)}`))
        })
      })
      outgoing.end(body)
    })
  }
}
