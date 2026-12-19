import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { SecretPlace } from '@quaerentor/kernel'

// AES-256-GCM as every secret at rest uses it (record 0008): a fresh nonce before the ciphertext, the tag after it, and data it is bound to.

const ALGORITHM = 'aes-256-gcm'
const NONCE_BYTES = 12
const TAG_BYTES = 16
export const KEY_BYTES = 32

/** The place of a secret as the data its ciphertext is bound to: copied to another row or field, it does not open. */
export const placeOf = ({ table, rowId, field }: SecretPlace): Buffer => Buffer.from(`${table}/${rowId}/${field}`)

export function seal(key: Buffer, plain: Buffer, data: Buffer): Buffer {
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv(ALGORITHM, key, nonce).setAAD(data)
  return Buffer.concat([nonce, cipher.update(plain), cipher.final(), cipher.getAuthTag()])
}

/** The plain bytes of a sealed value; throws when it was changed, or sealed with another key or other data. */
export function open(key: Buffer, sealed: Buffer, data: Buffer): Buffer {
  const decipher = createDecipheriv(ALGORITHM, key, sealed.subarray(0, NONCE_BYTES)).setAAD(data)
  decipher.setAuthTag(sealed.subarray(-TAG_BYTES))
  return Buffer.concat([decipher.update(sealed.subarray(NONCE_BYTES, -TAG_BYTES)), decipher.final()])
}
