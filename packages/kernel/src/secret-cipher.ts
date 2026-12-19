/** Where a secret is kept: its table, its row and its field. A record opens only at the place it was made for (record 0008). */
export interface SecretPlace {
  readonly table: string
  readonly rowId: string
  readonly field: string
}

/** What a process that only stores secrets holds: the API encrypts with the public key, and cannot open what it stored (record 0008). */
export interface SecretEncrypter {
  /** The record of a value, for its place. */
  encrypt(value: string, place: SecretPlace): string
  /** The id of the key pair a record names, to find the records a rotation has yet to move. */
  keyIdOf(record: string): string
}

/** What a runner holds: the private keys too, the current one and the older ones a rotation has not retired. */
export interface SecretCipher extends SecretEncrypter {
  /** The value of a record at its place; throws a `SecretRefused` when it does not open there. */
  decrypt(record: string, place: SecretPlace): string
}

/** A record that does not open: changed, made for another place, or of a key pair this process lacks. */
export class SecretRefused extends Error {
  constructor(reason: string) {
    super(`The secret does not open: ${reason}`)
    this.name = 'SecretRefused'
  }
}

/** The masked hint of a secret that a page shows: its last four characters, the rest hidden. */
export const hintOf = (value: string): string => `…${value.slice(-4)}`
