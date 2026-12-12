import { createHash } from 'node:crypto'

/** The namespace of the ids that the move of 0.1.0 makes: a UUID of its own, so that no other name-based id collides with them. */
const NAMESPACE = Buffer.from('7d2a3f8e5b1c4f6a9e0d8c7b6a594837', 'hex')

const VERSION_5 = 0x50
const VARIANT = 0x80

/** The id of a row that a record of 0.1.0 becomes: the same record of the same owner always gives the same id (a version 5 UUID). */
export function stableId(owner: string, kind: string, legacyId: string): string {
  const digest = createHash('sha1').update(NAMESPACE).update(`${owner}/${kind}/${legacyId}`).digest()
  const bytes = digest.subarray(0, 16)
  bytes[6] = (Number(bytes[6]) & 0x0f) | VERSION_5
  bytes[8] = (Number(bytes[8]) & 0x3f) | VARIANT
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
