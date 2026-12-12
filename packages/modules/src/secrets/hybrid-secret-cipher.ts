import {
  createCipheriv,
  createHash,
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  decapsulate,
  diffieHellman,
  encapsulate,
  generateKeyPairSync,
  hkdfSync,
  type KeyObject,
  randomBytes
} from 'node:crypto'
import { SecretRefused, type SecretCipher, type SecretEncrypter, type SecretPlace } from '@news-bot/kernel'
import type {} from './node-crypto-kem.js'

// The envelope of record 0008: a fresh content key encrypts the value with AES-256-GCM, bound to its place; an X25519 exchange with a fresh
// ephemeral key and an ML-KEM-768 encapsulation give two secrets that HKDF-SHA-256 combines into the key that wraps the content key. Breaking
// one of the two exchanges is not enough. Needs Node.js 24.7 or later.

export const SECRET_FORMAT_VERSION = 'v1'
export const SECRET_ALGORITHM = 'x25519-mlkem768-hkdfsha256-aes256gcm'

const KEY_ID = /^[a-z0-9][a-z0-9-]{0,31}$/
const NONCE_BYTES = 12
const TAG_BYTES = 16
const KEY_BYTES = 32

const encode = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url')
const decode = (text: string): Buffer => Buffer.from(text, 'base64url')

/** The public half of a key pair: what the API holds. */
interface PublicKeys {
  readonly id: string
  readonly x25519: KeyObject
  readonly mlKem: KeyObject
}

/** Both halves: what a runner holds. */
interface KeyPair extends PublicKeys {
  readonly x25519Private: KeyObject
  readonly mlKemPrivate: KeyObject
}

/** A key pair written as text, for the environment: `<id>.<X25519 key>.<ML-KEM-768 key>`, each key DER in base64url. */
function partsOf(text: string, kind: string): [string, Buffer, Buffer] {
  const parts = text.trim().split('.')
  const [id, x25519, mlKem] = parts.map(String)
  if (parts.length !== 3 || !KEY_ID.test(String(id)) || parts.includes('')) {
    throw new Error(`A ${kind} key of the secrets must be "<id>.<X25519 key>.<ML-KEM-768 key>"`)
  }
  return [String(id), decode(String(x25519)), decode(String(mlKem))]
}

export function readPublicKeys(text: string): PublicKeys {
  const [id, x25519, mlKem] = partsOf(text, 'public')
  return {
    id,
    x25519: createPublicKey({ key: x25519, format: 'der', type: 'spki' }),
    mlKem: createPublicKey({ key: mlKem, format: 'der', type: 'spki' })
  }
}

function readKeyPair(text: string): KeyPair {
  const [id, x25519, mlKem] = partsOf(text, 'private')
  const x25519Private = createPrivateKey({ key: x25519, format: 'der', type: 'pkcs8' })
  const mlKemPrivate = createPrivateKey({ key: mlKem, format: 'der', type: 'pkcs8' })
  return {
    id,
    x25519Private,
    mlKemPrivate,
    x25519: createPublicKey(x25519Private),
    mlKem: createPublicKey(mlKemPrivate)
  }
}

/** A new key pair of the secrets, as its public and its private text; the private one is the runners' and its offline backup's only. */
export function generateSecretKeyPair(id: string): { readonly publicKey: string; readonly privateKey: string } {
  if (!KEY_ID.test(id)) throw new Error('The id of a key pair is lower-case letters, digits and hyphens, at most 32')
  const x25519 = generateKeyPairSync('x25519')
  const mlKem = generateKeyPairSync('ml-kem-768')
  const spki = (key: KeyObject): string => encode(key.export({ format: 'der', type: 'spki' }))
  const pkcs8 = (key: KeyObject): string => encode(key.export({ format: 'der', type: 'pkcs8' }))
  return {
    publicKey: `${id}.${spki(x25519.publicKey)}.${spki(mlKem.publicKey)}`,
    privateKey: `${id}.${pkcs8(x25519.privateKey)}.${pkcs8(mlKem.privateKey)}`
  }
}

const placeOf = ({ table, rowId, field }: SecretPlace): Buffer => Buffer.from(`${table}/${rowId}/${field}`)

function seal(key: Buffer, plain: Buffer, data: Buffer): Buffer {
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(data)
  return Buffer.concat([nonce, cipher.update(plain), cipher.final(), cipher.getAuthTag()])
}

function open(key: Buffer, sealed: Buffer, data: Buffer): Buffer {
  const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, NONCE_BYTES)).setAAD(data)
  decipher.setAuthTag(sealed.subarray(-TAG_BYTES))
  return Buffer.concat([decipher.update(sealed.subarray(NONCE_BYTES, -TAG_BYTES)), decipher.final()])
}

/** The key that wraps a content key: both exchanges' secrets, bound to both ciphertexts and both public keys of the recipient. */
function wrappingKey(
  xSecret: Buffer,
  kemSecret: Buffer,
  ephemeral: Buffer,
  kemCiphertext: Buffer,
  keys: PublicKeys
): Buffer {
  const der = (key: KeyObject): Buffer => key.export({ format: 'der', type: 'spki' })
  // HKDF's info holds at most 1024 bytes, less than the ML-KEM key and ciphertext: they enter by their digest, the transcript's hash
  const transcript = createHash('sha256')
  for (const part of [ephemeral, kemCiphertext, der(keys.x25519), der(keys.mlKem)]) transcript.update(part)
  const info = Buffer.concat([Buffer.from(SECRET_ALGORITHM), transcript.digest()])
  return Buffer.from(hkdfSync('sha256', Buffer.concat([xSecret, kemSecret]), Buffer.alloc(0), info, KEY_BYTES))
}

const headerOf = (keyId: string): string => `${SECRET_FORMAT_VERSION}.${SECRET_ALGORITHM}.${keyId}`

/** The API's half: encrypts with the current public key, and holds no private key, so it cannot open a record. */
export class HybridSecretEncrypter implements SecretEncrypter {
  private readonly keys: PublicKeys

  constructor(publicKey: string) {
    this.keys = readPublicKeys(publicKey)
  }

  encrypt(value: string, place: SecretPlace): string {
    const header = headerOf(this.keys.id)
    const ephemeral = generateKeyPairSync('x25519')
    const ephemeralPublic = ephemeral.publicKey.export({ format: 'der', type: 'spki' })
    const xSecret = diffieHellman({ privateKey: ephemeral.privateKey, publicKey: this.keys.x25519 })
    const { sharedKey, ciphertext } = encapsulate(this.keys.mlKem)
    const contentKey = randomBytes(KEY_BYTES)
    const wrapped = seal(
      wrappingKey(xSecret, sharedKey, ephemeralPublic, ciphertext, this.keys),
      contentKey,
      Buffer.from(header)
    )
    const sealed = seal(contentKey, Buffer.from(value, 'utf8'), Buffer.concat([Buffer.from(header), placeOf(place)]))
    return [header, encode(ephemeralPublic), encode(ciphertext), encode(wrapped), encode(sealed)].join('.')
  }

  keyIdOf(record: string): string {
    return record.split('.').slice(2, 3).join('')
  }
}

/** A runner's cipher: encrypts with the current public key, and opens a record of any key pair it holds, the retiring ones too. */
export class HybridSecretCipher extends HybridSecretEncrypter implements SecretCipher {
  private readonly pairs: ReadonlyMap<string, KeyPair>

  /** `privateKeys`: the key pairs, separated by commas, the current one among them. */
  constructor(publicKey: string, privateKeys: string) {
    super(publicKey)
    this.pairs = new Map(
      privateKeys
        .split(',')
        .filter((text) => text.trim() !== '')
        .map((text) => readKeyPair(text))
        .map((pair) => [pair.id, pair])
    )
  }

  decrypt(record: string, place: SecretPlace): string {
    const [version, algorithm, keyId = '', ephemeral = '', kemCiphertext = '', wrapped = '', sealed = '', ...rest] =
      record.split('.')
    if (version !== SECRET_FORMAT_VERSION || algorithm !== SECRET_ALGORITHM || rest.length > 0) {
      throw new SecretRefused('a format or an algorithm this process does not know')
    }
    const pair = this.pairs.get(keyId)
    if (pair === undefined) throw new SecretRefused(`no private key of the key id "${keyId}"`)
    const header = Buffer.from(headerOf(keyId))
    try {
      const ephemeralPublic = decode(ephemeral)
      const ciphertext = decode(kemCiphertext)
      const xSecret = diffieHellman({
        privateKey: pair.x25519Private,
        publicKey: createPublicKey({ key: ephemeralPublic, format: 'der', type: 'spki' })
      })
      const kemSecret = decapsulate(pair.mlKemPrivate, ciphertext)
      const contentKey = open(
        wrappingKey(xSecret, kemSecret, ephemeralPublic, ciphertext, pair),
        decode(wrapped),
        header
      )
      return open(contentKey, decode(sealed), Buffer.concat([header, placeOf(place)])).toString('utf8')
    } catch {
      throw new SecretRefused('changed, or made for another place')
    }
  }
}
