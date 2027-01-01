import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import type { LookupFunction, Socket } from 'node:net'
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
import { type CertificateTrust, CONNECT_MS, connectJudged } from './fetcher-tls.js'
import type { ConnectionGuard } from './fetcher-address.js'
import { FETCHER_PATHS, resultOf, type WireStep } from './fetcher-protocol.js'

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
  /** Judges the remote address of every connection before the secret is sent over it (I-247); the tests give their own. */
  readonly guard?: ConnectionGuard
  /** How a name is resolved when the connection is made: the tests give their own. */
  readonly lookup?: LookupFunction
}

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
    const { address, fingerprint, connectMs, ca, guard, lookup } = this.options
    // One connection for the request, made and judged before anything is sent over it: where it reached (I-247), and, on TLS, its certificate (by the fingerprint pinned, or by the authorities)
    const trust: CertificateTrust | undefined =
      new URL(address).protocol !== 'https:'
        ? undefined
        : fingerprint !== undefined
          ? { kind: 'fingerprint', expected: fingerprint }
          : { kind: 'authority', ...(ca !== undefined && { ca }) }
    const { socket } = await connectJudged(address, trust, {
      ...(connectMs !== undefined && { connectMs }),
      ...(guard !== undefined && { guard }),
      ...(lookup !== undefined && { lookup }),
      signal
    }).catch((error: unknown) => {
      // A request that was given up while it was being connected is a request that ran out of time, as it was when the connection was made by the request itself
      if (signal.aborted) throw new DataRequestRefused(DATA_REQUEST_REFUSAL.Timeout, host)
      throw error
    })
    try {
      return await this.callOver(path, body, signal, limit, host, socket)
    } finally {
      socket.destroy()
    }
  }

  private callOver(
    path: string,
    body: string | undefined,
    signal: AbortSignal,
    limit: number,
    host: string,
    socket: Socket
  ): Promise<string> {
    const { address, secret, stepMs } = this.options
    const url = new URL(path, address)
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest
    return new Promise<string>((resolve, reject) => {
      const outgoing = send(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          authorization: `Bearer ${secret}`,
          ...(body !== undefined && {
            'content-type': 'application/json',
            'content-length': String(Buffer.byteLength(body))
          })
        },
        // A connection that was made and judged is used as it is, with no agent, which would make its own, ask an authority about the certificate and reach where it likes
        createConnection: () => socket,
        signal
      })
      // With a connection of its own the request has no agent to set the time of a step on the socket
      outgoing.setTimeout(stepMs ?? STEP_MS)
      outgoing.on('timeout', () => {
        outgoing.destroy(new Error('the fetching server did not answer in time'))
      })
      outgoing.on('error', (error: Error) => {
        if (signal.aborted) reject(new DataRequestRefused(DATA_REQUEST_REFUSAL.Timeout, host))
        else reject(new DataRequestFailed(`the fetching server did not answer: ${error.message}`))
      })
      outgoing.on('response', (incoming) => {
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
