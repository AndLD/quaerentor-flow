import { SecretRefused } from '@quaerentor/kernel'
import {
  generateSecretKeyPair,
  HybridSecretCipher,
  HybridSecretEncrypter,
  SECRET_ALGORITHM,
  SECRET_FORMAT_VERSION,
  SymmetricSecretCipher
} from '../../src/secrets/index.js'

// Needs Node.js 24.7 or later (ML-KEM-768 of `crypto`), as the service's workspaces run on (record 0008)

const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
const place = { table: 'bot_secrets', rowId: 'bot-1/main', field: 'token' }
const current = generateSecretKeyPair('2026-12')
const older = generateSecretKeyPair('2026-06')

/** The record with one character of its part `index` changed. */
function changed(record: string, index: number): string {
  const parts = record.split('.')
  const part = parts[index] ?? ''
  parts[index] = `${part.slice(0, 10)}${part[10] === 'A' ? 'B' : 'A'}${part.slice(11)}`
  return parts.join('.')
}

describe('the secrets at rest', () => {
  const cipher = new HybridSecretCipher(current.publicKey, `${current.privateKey},${older.privateKey}`)

  it('opens what it sealed, at its place, and the record names its format, its algorithm and its key id only', () => {
    const record = cipher.encrypt(TOKEN, place)

    expect(cipher.decrypt(record, place)).toBe(TOKEN)
    expect(record.split('.').slice(0, 3)).toEqual([SECRET_FORMAT_VERSION, SECRET_ALGORITHM, '2026-12'])
    expect(record).not.toContain(TOKEN)
    expect(record).not.toContain(TOKEN.slice(-10))
    expect(cipher.keyIdOf(record)).toBe('2026-12')
    expect(cipher.encrypt(TOKEN, place)).not.toBe(record)
  })

  it.each([3, 4, 5, 6])('refuses a record with one byte of its part %s changed', (index) => {
    expect(() => cipher.decrypt(changed(cipher.encrypt(TOKEN, place), index), place)).toThrow(SecretRefused)
  })

  it('refuses a record copied to another row or field, of another format, or of a key id it lacks', () => {
    const record = cipher.encrypt(TOKEN, place)

    expect(() => cipher.decrypt(record, { ...place, rowId: 'bot-2/main' })).toThrow('made for another place')
    expect(() => cipher.decrypt(record, { ...place, field: 'other' })).toThrow(SecretRefused)
    expect(() => cipher.decrypt(record.replace('v1.', 'v2.'), place)).toThrow('a format or an algorithm')
    expect(() => cipher.decrypt(`${record}.more`, place)).toThrow('a format or an algorithm')
    expect(() => cipher.decrypt(record.replace('.2026-12.', '.2025-01.'), place)).toThrow(
      'no private key of the key id "2025-01"'
    )
    expect(() => cipher.decrypt('v1', place)).toThrow(SecretRefused)
  })

  it('still opens a record of the older key pair after a rotation, and seals new ones with the current one', () => {
    const before = new HybridSecretEncrypter(older.publicKey).encrypt(TOKEN, place)

    expect(cipher.keyIdOf(before)).toBe('2026-06')
    expect(cipher.decrypt(before, place)).toBe(TOKEN)
    expect(cipher.keyIdOf(cipher.encrypt(TOKEN, place))).toBe('2026-12')
    expect(() => new HybridSecretCipher(current.publicKey, current.privateKey).decrypt(before, place)).toThrow(
      SecretRefused
    )
  })

  it("gives the API's process no way to open a record: it holds the public key only", () => {
    const encrypter = new HybridSecretEncrypter(current.publicKey)
    const record = encrypter.encrypt(TOKEN, place)

    expect('decrypt' in encrypter).toBe(false)
    expect(current.publicKey).not.toContain(current.privateKey.split('.')[1])
    expect(cipher.decrypt(record, place)).toBe(TOKEN)
    // The public text read as a private key of the runner is refused, so a mixed-up configuration fails at the start
    expect(() => new HybridSecretCipher(current.publicKey, current.publicKey)).toThrow()
  })

  it('refuses a key of the wrong shape, and a key pair of a wrong id', () => {
    expect(() => new HybridSecretEncrypter('2026-12.only-one-part')).toThrow(
      'must be "<id>.<X25519 key>.<ML-KEM-768 key>"'
    )
    expect(() => new HybridSecretEncrypter(`Bad_Id.${current.publicKey.split('.').slice(1).join('.')}`)).toThrow(
      'A public key'
    )
    expect(() => new HybridSecretEncrypter(`${current.publicKey}.extra`)).toThrow('A public key')
    expect(() => generateSecretKeyPair('Bad Id')).toThrow('The id of a key pair')
    expect(
      new HybridSecretCipher(current.publicKey, ` ${current.privateKey} ,`).decrypt(cipher.encrypt(TOKEN, place), place)
    ).toBe(TOKEN)
  })
})

describe("the cipher of the sessions' tokens", () => {
  const key = Buffer.alloc(32, 7).toString('base64url')
  const place = { table: 'sessions', rowId: 'one', field: 'access_token' }

  it('opens a value at its place only, with the same key', () => {
    const cipher = new SymmetricSecretCipher(key)
    const record = cipher.encrypt('a token', place)

    expect(record).toMatch(/^v1\.aes256gcm\.[\w-]+$/)
    expect(cipher.encrypt('a token', place)).not.toBe(record)
    expect(cipher.decrypt(record, place)).toBe('a token')
    expect(() => cipher.decrypt(record, { ...place, rowId: 'two' })).toThrow(SecretRefused)
    const other = new SymmetricSecretCipher(Buffer.alloc(32, 8).toString('base64url'))
    expect(() => other.decrypt(record, place)).toThrow(SecretRefused)
  })

  it('takes a key of 32 bytes only', () => {
    expect(() => new SymmetricSecretCipher('short')).toThrow('32 bytes')
  })
})
