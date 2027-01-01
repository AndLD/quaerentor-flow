import { randomBytes } from 'node:crypto'
import { request as httpsRequest } from 'node:https'
import { connect as netConnect, isIP, type LookupFunction, type Socket } from 'node:net'
import { connect } from 'node:tls'
import { TransportUnavailable, UNAVAILABLE } from '../../application/outside-transport.js'
import { connectionGuard, type ConnectionGuard } from './fetcher-address.js'
import { FETCHER_PATHS, proofHolds, proofTokenOf, type WireProof } from './fetcher-protocol.js'

// The certificate of a fetching server that is not of a public authority (record 0015, 28.10): the main server trusts the one that the server proved with the secret at its
// first check, and none other. It never takes the server's word for the certificate: the proof is a mac of a nonce of its own and of the certificate's fingerprint.

/** How long to wait to be connected. */
export const CONNECT_MS = 3000

/** The codes of a TLS connection that refused a certificate that no authority vouches for. */
export const CERTIFICATE_ERROR =
  /^(DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_|CERT_|ERR_TLS_CERT)/

/** A connection that is established, and whose remote address was judged before anything was sent over it: the caller trusts nothing else about it. */
export interface Connected {
  readonly socket: Socket
  /** The SHA-256 fingerprint of the certificate that was presented; none on a plain connection. */
  readonly fingerprint: string | undefined
}

/** How the certificate of a server on TLS is judged: by its fingerprint alone, or by the authorities (with an authority of its own, `ca`). */
export type CertificateTrust =
  | { readonly kind: 'fingerprint'; readonly expected: string | undefined }
  | { readonly kind: 'authority'; readonly ca?: string }

export interface ConnectOptions {
  readonly connectMs?: number
  /** Judges the remote address of the socket: the tests give their own. */
  readonly guard?: ConnectionGuard
  /** How a name is resolved when the connection is made; the system's by default, and the tests give their own. */
  readonly lookup?: LookupFunction
  /** The connection is given up when it aborts. */
  readonly signal?: AbortSignal
  /** How a plain socket is opened; the tests open ones that the system gives up on in ways that a real connection hardly does. */
  readonly open?: (target: { host: string; port: number; lookup?: LookupFunction }) => Socket
}

const hostOfAddress = (url: URL): string => url.hostname.replace(/^\[|\]$/g, '')

/**
 * Connects to a server and judges what the connection reached before anything is sent over it, so that a secret never leaves for a machine that is not the server: the remote address
 * of the socket is held to the rule of the page (the machine's own and the main server's services are refused, IPv4 and IPv6, a mapped address too), and, on TLS, the certificate is held
 * to `trust`. It is one connection, which the caller then sends its request over. Throws `TransportUnavailable`.
 */
export function connectJudged(
  address: string,
  trust: CertificateTrust | undefined,
  options: ConnectOptions = {}
): Promise<Connected> {
  const url = new URL(address)
  const host = hostOfAddress(url)
  const guard = options.guard ?? connectionGuard
  const tls = url.protocol === 'https:'
  const port = Number(url.port === '' ? (tls ? 443 : 80) : url.port)
  return new Promise<Connected>((resolve, reject) => {
    const tlsSocket = tls
      ? connect({
          host,
          port,
          ...(isIP(host) === 0 && { servername: host }),
          rejectUnauthorized: trust?.kind === 'authority',
          ...(trust?.kind === 'authority' && trust.ca !== undefined && { ca: trust.ca }),
          ALPNProtocols: ['http/1.1'],
          ...(options.lookup !== undefined && { lookup: options.lookup })
        })
      : undefined
    const socket: Socket =
      tlsSocket ??
      (options.open ?? netConnect)({ host, port, ...(options.lookup !== undefined && { lookup: options.lookup }) })
    let finished = false
    let judged = false
    let secured = !tls
    const end = (failure?: TransportUnavailable): void => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      if (failure === undefined) return
      socket.destroy()
      reject(failure)
    }
    const timer = setTimeout(() => {
      end(new TransportUnavailable(address, 'no connection in time'))
    }, options.connectMs ?? CONNECT_MS)
    const settle = (): void => {
      if (finished || !judged || !secured) return
      // A peer that closed meanwhile leaves a socket that raised no error and is of no use
      if (socket.destroyed) {
        end(new TransportUnavailable(address, 'no connection: it closed the connection'))
        return
      }
      const fingerprint = tlsSocket?.getPeerCertificate().fingerprint256
      if (trust?.kind === 'fingerprint' && trust.expected !== undefined && fingerprint !== trust.expected) {
        end(
          new TransportUnavailable(
            address,
            'its certificate is not the one that it proved at its first check',
            false,
            UNAVAILABLE.Certificate
          )
        )
        return
      }
      end()
      resolve({ socket, fingerprint })
    }
    socket.on('error', (error: NodeJS.ErrnoException) => {
      end(
        new TransportUnavailable(
          address,
          `no connection: ${error.message}`,
          false,
          CERTIFICATE_ERROR.test(error.code ?? '') ? UNAVAILABLE.Certificate : UNAVAILABLE.Connection
        )
      )
    })
    socket.once('close', () => {
      end(new TransportUnavailable(address, 'no connection: it closed the connection'))
    })
    options.signal?.addEventListener(
      'abort',
      () => {
        end(new TransportUnavailable(address, 'no connection: it was given up'))
      },
      { once: true }
    )
    // The address is judged as soon as the connection is made, and nothing but the opening of TLS goes over it before the verdict
    socket.once('connect', () => {
      // A peer that is gone at once has no address to judge: no connection, and not a verdict about where it went
      if (socket.remoteAddress === undefined) {
        end(new TransportUnavailable(address, 'no connection: it closed the connection'))
        return
      }
      guard.problemOf(host, socket.remoteAddress).then(
        (problem) => {
          if (problem !== undefined) {
            end(
              new TransportUnavailable(
                address,
                `the connection reached ${problem === 'address-main' ? 'a service of the main server' : 'this machine'}, which no fetching server is`,
                false,
                UNAVAILABLE.Address
              )
            )
          } else {
            judged = true
            settle()
          }
        },
        () => {
          end(
            new TransportUnavailable(
              address,
              'the address that it reached could not be judged',
              false,
              UNAVAILABLE.Address
            )
          )
        }
      )
    })
    if (tls) {
      socket.once('secureConnect', () => {
        secured = true
        settle()
      })
    }
  })
}

/** What the proof of a certificate came to. */
export type Proof =
  | { readonly kind: 'proved'; readonly fingerprint: string }
  /** It answered, but could not prove its certificate: it does not hold it, or the proof is not the secret's. */
  | { readonly kind: 'unproven'; readonly detail: string }
  /** It answered with 401: it does not know the secret. */
  | { readonly kind: 'wrong-secret' }
  /** It answered with 404, or with what no fetching server says. */
  | { readonly kind: 'not-fetcher' }

/**
 * The first check of a certificate: connects without trusting it, asks the server for the proof of a nonce that this call made, with a token that is made of the secret and
 * is good for nothing else, and holds the certificate as the server's only when the proof is the secret's mac of that nonce and of that certificate. Throws `TransportUnavailable`
 * when there is no connection.
 */
export async function proveCertificate(
  address: string,
  secret: string,
  connectMs?: number,
  answerMs = 5000,
  guard?: ConnectionGuard
): Promise<Proof> {
  const connected = await connectJudged(
    address,
    { kind: 'fingerprint', expected: undefined },
    { ...(connectMs !== undefined && { connectMs }), ...(guard !== undefined && { guard }) }
  )
  const { socket } = connected
  const fingerprint = connected.fingerprint as string
  const nonce = randomBytes(24).toString('hex')
  try {
    const { status, text } = await new Promise<{ status: number; text: string }>((resolve, reject) => {
      const outgoing = httpsRequest(new URL(`${FETCHER_PATHS.proof}?nonce=${nonce}`, address), {
        method: 'GET',
        headers: { authorization: `Bearer ${proofTokenOf(secret)}` },
        // With a connection of its own, and no agent: an agent would make its own, and ask an authority about the certificate
        createConnection: () => socket,
        // The connection was made by `connectJudged`, so the request's own timeout does not watch it: a signal does
        signal: AbortSignal.timeout(answerMs)
      })
      outgoing.on('error', reject)
      outgoing.on('response', (incoming) => {
        const chunks: Buffer[] = []
        let size = 0
        incoming.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > 4096) incoming.destroy(new Error('the answer is too long'))
          else chunks.push(chunk)
        })
        incoming.on('error', reject)
        incoming.on('end', () => {
          resolve({ status: incoming.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') })
        })
      })
      outgoing.end()
    }).catch((error: unknown) => {
      throw new TransportUnavailable(address, `no answer: ${(error as Error).message}`)
    })
    if (status === 401) return { kind: 'wrong-secret' }
    if (status === 404) return { kind: 'not-fetcher' }
    const wire = wireProofOf(text)
    if (status !== 200 || wire === undefined) return { kind: 'not-fetcher' }
    if (!wire.bound) return { kind: 'unproven', detail: 'the server does not hold the certificate it is reached by' }
    return proofHolds(secret, nonce, fingerprint, wire.proof)
      ? { kind: 'proved', fingerprint }
      : { kind: 'unproven', detail: 'the proof is not the one of the secret for this certificate' }
  } finally {
    socket.destroy()
  }
}

function wireProofOf(text: string): WireProof | undefined {
  try {
    const value = JSON.parse(text) as Partial<WireProof>
    return typeof value.proof === 'string' && typeof value.bound === 'boolean'
      ? { proof: value.proof, bound: value.bound }
      : undefined
  } catch {
    return undefined
  }
}
