import { SecretRefused, type SecretCipher, type SecretPlace } from '@quaerentor/kernel'

const placeText = ({ table, rowId, field }: SecretPlace): string =>
  Buffer.from(`${table}/${rowId}/${field}`).toString('base64url')

/** A cipher of the tests: a record names its key id and its place, and holds the value encoded, never as it is. */
export class FakeCipher implements SecretCipher {
  constructor(private readonly keyId = 'current') {}

  encrypt(value: string, place: SecretPlace): string {
    return `fake.${this.keyId}.${placeText(place)}.${Buffer.from(value).toString('base64url')}`
  }

  keyIdOf(record: string): string {
    return record.split('.').slice(1, 2).join('')
  }

  decrypt(record: string, place: SecretPlace): string {
    const [, , madeFor, value] = record.split('.')
    if (madeFor !== placeText(place)) throw new SecretRefused('made for another place')
    return Buffer.from(String(value), 'base64url').toString()
  }
}
