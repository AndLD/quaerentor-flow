import { X509Certificate } from 'node:crypto'
import type { SnsCertificates } from '../application/sns-messages.js'

/** A certificate is a kilobyte or two; what is bigger is not one. */
const MAX_BYTES = 16 * 1024
const TIMEOUT_MS = 10_000
/** The certificates kept in memory: SNS has few, and the kept ones are looked at again for their validity each time. */
const MAX_KEPT = 16
const KEPT_MS = 60 * 60 * 1000

async function textOf(response: Response): Promise<string> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of (response.body ?? []) as AsyncIterable<Uint8Array>) {
    size += chunk.length
    if (size > MAX_BYTES) throw new Error('The signing certificate of SNS is too big')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * The signing certificates of Amazon SNS, fetched from the address a message names (the caller has checked it is SNS's own host over https): no
 * redirect is followed, the wait and the size are limited, and what was fetched is kept in memory for an hour.
 */
export class FetchedSnsCertificates implements SnsCertificates {
  private readonly kept = new Map<string, { pem: string; at: number }>()

  constructor(private readonly now: () => number = Date.now) {}

  async pemAt(url: string): Promise<string> {
    const kept = this.kept.get(url)
    if (kept !== undefined && this.now() - kept.at < KEPT_MS) return kept.pem
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' })
    if (!response.ok) throw new Error(`The signing certificate of SNS was not given: ${String(response.status)}`)
    const pem = await textOf(response)
    // What is not a certificate is not kept: a body that is wrong once must not refuse the genuine messages for an hour
    new X509Certificate(pem)
    if (this.kept.size >= MAX_KEPT) this.kept.delete(this.kept.keys().next().value as string)
    this.kept.set(url, { pem, at: this.now() })
    return pem
  }
}
