// What the main server and a fetching server say to each other (record 0015, 28.4). The fetching server takes one step of a guarded request
// (an HTTPS address and what to send it, as `GuardedFetcher.send` takes it) and answers with what the site answered, or why it did not. The
// redirects, the block list of domains and the keys stay with the main server, which sends each step on its own.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { DATA_REQUEST_REFUSAL, type DataRequestRefusal } from '../../domain/data-request.js'
import type { DataRequestAnswer } from '../../application/guarded-fetcher.js'

export const FETCHER_PATHS = {
  /** One step of a guarded request. */
  step: '/v1/step',
  /** Whether the server answers: it needs the secret too, like every path. */
  ready: '/v1/ready',
  /** The proof of the certificate at the first check (28.10): it asks for a token made of the secret, never the secret. */
  proof: '/v1/proof'
} as const

/** The most bytes of a step that a fetching server reads: an address, its headers and a body are far under it. */
export const MAX_STEP_BYTES = 64 * 1024

/** What the main server sends for a step; the signal stays with the main server, and the server keeps the time of a step itself. */
export interface WireStep {
  readonly method: 'GET' | 'POST'
  readonly url: string
  readonly headers: Readonly<Record<string, string>>
  readonly body?: string
  readonly maxAnswerBytes?: number
}

/** What a fetching server answers with status 200: the answer of the site, or what stopped the step. Any other status is the server's own, and no step was fetched. */
export type WireResult =
  | { readonly result: 'answer'; readonly answer: DataRequestAnswer }
  | { readonly result: 'refused'; readonly refusal: DataRequestRefusal; readonly host: string }
  | { readonly result: 'failed'; readonly reason: string; readonly status?: number; readonly retryAfterMs?: number }

const REFUSALS: readonly string[] = Object.values(DATA_REQUEST_REFUSAL)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** The step in a body, or nothing when it is not one. */
export function stepOf(text: string): WireStep | undefined {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!isRecord(value)) return undefined
  const { method, url, headers, body, maxAnswerBytes } = value
  if ((method !== 'GET' && method !== 'POST') || typeof url !== 'string' || !isRecord(headers)) return undefined
  if (Object.values(headers).some((header) => typeof header !== 'string')) return undefined
  if (body !== undefined && typeof body !== 'string') return undefined
  if (maxAnswerBytes !== undefined && (!isNumber(maxAnswerBytes) || maxAnswerBytes < 1)) return undefined
  return {
    method,
    url,
    headers: headers as Record<string, string>,
    ...(body !== undefined && { body }),
    ...(maxAnswerBytes !== undefined && { maxAnswerBytes })
  }
}

/** The result in a body, or nothing when it is not one: a server that answers anything else is not a fetching server. */
export function resultOf(text: string): WireResult | undefined {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!isRecord(value)) return undefined
  if (value['result'] === 'answer' && isRecord(value['answer'])) {
    const { status, contentType, body, location, retryAfterMs } = value['answer']
    if (!isNumber(status) || typeof contentType !== 'string' || typeof body !== 'string') return undefined
    return {
      result: 'answer',
      answer: {
        status,
        contentType,
        body,
        ...(typeof location === 'string' && { location }),
        ...(isNumber(retryAfterMs) && { retryAfterMs })
      }
    }
  }
  if (value['result'] === 'refused') {
    const { refusal, host } = value
    if (typeof refusal !== 'string' || !REFUSALS.includes(refusal) || typeof host !== 'string') return undefined
    return { result: 'refused', refusal: refusal as DataRequestRefusal, host }
  }
  if (value['result'] === 'failed') {
    const { reason, status, retryAfterMs } = value
    if (typeof reason !== 'string') return undefined
    return {
      result: 'failed',
      reason,
      ...(isNumber(status) && { status }),
      ...(isNumber(retryAfterMs) && { retryAfterMs })
    }
  }
  return undefined
}

/**
 * The token that a caller proves the first check of a certificate with (28.10): it is derived from the secret and is good for the proof path alone, so a caller that has
 * not yet trusted the certificate it is talking to never sends the secret itself, and a man in the middle that reads the token cannot ask a step.
 */
export const proofTokenOf = (secret: string): string =>
  createHmac('sha256', secret).update('fetcher-proof-token').digest('hex')

/** What the server answers to a nonce: the secret's proof of the nonce and of the fingerprint of the certificate that the server holds, so that the proof holds for that certificate alone. */
export const proofOf = (secret: string, nonce: string, fingerprint: string): string =>
  createHmac('sha256', secret).update(`fetcher-proof\n${nonce}\n${fingerprint}`).digest('hex')

/** Whether a proof is the one that the secret makes of this nonce and this fingerprint. */
export function proofHolds(secret: string, nonce: string, fingerprint: string, proof: string): boolean {
  const expected = Buffer.from(proofOf(secret, nonce, fingerprint))
  const given = Buffer.from(proof)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

/** A nonce of the proof: hexadecimal, long enough that none is asked twice. */
export const NONCE = /^[0-9a-f]{32,64}$/

/** What the server answers on the proof path with status 200. */
export interface WireProof {
  readonly proof: string
  /** The server holds the certificate it is reached by, so the proof is for that certificate; one behind a proxy that holds it cannot. */
  readonly bound: boolean
}
