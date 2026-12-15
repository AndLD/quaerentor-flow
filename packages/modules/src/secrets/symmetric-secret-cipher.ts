import { SecretRefused, type SecretPlace } from '@quaerentor/kernel'
import { KEY_BYTES, open, placeOf, seal } from './aes-gcm.js'

const HEADER = 'v1.aes256gcm'

/**
 * The cipher of what the API itself must open again, the tokens of the sessions (record 0008): AES-256-GCM with a key of its environment,
 * 32 random bytes in base64url. The users' tokens and keys are never kept with it: those only the runners open.
 */
export class SymmetricSecretCipher {
  private readonly key: Buffer

  constructor(key: string) {
    this.key = Buffer.from(key, 'base64url')
    if (this.key.length !== KEY_BYTES) throw new Error(`The key must be ${String(KEY_BYTES)} bytes in base64url`)
  }

  encrypt(value: string, place: SecretPlace): string {
    return `${HEADER}.${seal(this.key, Buffer.from(value, 'utf8'), this.boundTo(place)).toString('base64url')}`
  }

  /** The value of a record at its place; throws a `SecretRefused` when it does not open there. */
  decrypt(record: string, place: SecretPlace): string {
    try {
      const sealed = Buffer.from(record.slice(HEADER.length + 1), 'base64url')
      return open(this.key, sealed, this.boundTo(place)).toString('utf8')
    } catch {
      throw new SecretRefused('changed, or made for another place or with another key')
    }
  }

  private boundTo(place: SecretPlace): Buffer {
    return Buffer.concat([Buffer.from(HEADER), placeOf(place)])
  }
}
