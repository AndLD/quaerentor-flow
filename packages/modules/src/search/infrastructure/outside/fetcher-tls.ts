import { randomBytes } from 'node:crypto'
import { request as httpsRequest } from 'node:https'
import { isIP } from 'node:net'
import { connect, type TLSSocket } from 'node:tls'
import { TransportUnavailable, UNAVAILABLE } from '../../application/outside-transport.js'
import { FETCHER_PATHS, proofHolds, proofTokenOf, type WireProof } from './fetcher-protocol.js'

// The certificate of a fetching server that is not of a public authority (record 0015, 28.10): the main server trusts the one that the server proved with the secret at its
// first check, and none other. It never takes the server's word for the certificate: the proof is a mac of a nonce of its own and of the certificate's fingerprint.

/** How long to wait to be connected. */
export const CONNECT_MS = 3000

/** A TLS connection that is established and whose certificate is judged only by its fingerprint: the caller trusts nothing else about it. */
export interface Connected {
  readonly socket: TLSSocket
  readonly fingerprint: string
}

/**
 * Connects to a server over TLS without asking an authority about its certificate, and reads the SHA-256 fingerprint of what it presented. With `expected`, a certificate
 * that is another is refused before anything is sent over the connection, so that a secret never reaches a machine that is not the pinned one.
 */
export function connectPinned(
  address: string,
  expected: string | undefined,
  connectMs: number = CONNECT_MS
): Promise<Connected> {
  const url = new URL(address)
  const host = url.hostname.replace(/^\[|\]$/g, '')
  return new Promise<Connected>((resolve, reject) => {
    const socket = connect({
      host,
      port: Number(url.port === '' ? 443 : url.port),
      ...(isIP(host) === 0 && { servername: host }),
      rejectUnauthorized: false,
      ALPNProtocols: ['http/1.1']
    })
    const timer = setTimeout(() => {
      socket.destroy()
      reject(new TransportUnavailable(address, 'no connection in time'))
    }, connectMs)
    socket.once('error', (error: Error) => {
      clearTimeout(timer)
      reject(new TransportUnavailable(address, `no connection: ${error.message}`))
    })
    socket.once('secureConnect', () => {
      clearTimeout(timer)
      const fingerprint = socket.getPeerCertificate().fingerprint256
      if (typeof fingerprint !== 'string') {
        socket.destroy()
        reject(new TransportUnavailable(address, 'it presented no certificate', false, UNAVAILABLE.Certificate))
      } else if (expected !== undefined && fingerprint !== expected) {
        socket.destroy()
        reject(
          new TransportUnavailable(
            address,
            'its certificate is not the one that it proved at its first check',
            false,
            UNAVAILABLE.Certificate
          )
        )
      } else {
        resolve({ socket, fingerprint })
      }
    })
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
export async function proveCertificate(address: string, secret: string, connectMs?: number): Promise<Proof> {
  const { socket, fingerprint } = await connectPinned(address, undefined, connectMs)
  const nonce = randomBytes(24).toString('hex')
  try {
    const { status, text } = await new Promise<{ status: number; text: string }>((resolve, reject) => {
      const outgoing = httpsRequest(new URL(`${FETCHER_PATHS.proof}?nonce=${nonce}`, address), {
        method: 'GET',
        headers: { authorization: `Bearer ${proofTokenOf(secret)}` },
        // With a connection of its own, and no agent: an agent would make its own, and ask an authority about the certificate
        createConnection: () => socket,
        timeout: 5000
      })
      outgoing.on('timeout', () => {
        outgoing.destroy(new Error('no answer in time'))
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
      throw new TransportUnavailable(address, `no answer: ${error instanceof Error ? error.message : String(error)}`)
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
