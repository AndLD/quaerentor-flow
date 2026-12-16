import { SecretRefused, type SecretPlace } from '@quaerentor/kernel'

/** What opens and seals the kept refresh token: the identity's cipher, which the sessions' tokens are sealed with too. */
export interface TokenCipher {
  encrypt(value: string, place: SecretPlace): string
  decrypt(record: string, place: SecretPlace): string
}

/** Where the refresh token a deletion keeps is sealed: the row of the deletion, which is the user's id. */
export const deletionTokenPlace = (userId: string): SecretPlace => ({
  table: 'account_deletions',
  rowId: userId,
  field: 'refresh_token'
})

/** The kept token of a deletion, or nothing when there is none or it does not open (the key was changed). */
export function openedToken(
  cipher: Pick<TokenCipher, 'decrypt'>,
  userId: string,
  record: string | null
): string | null {
  if (record === null) return null
  try {
    return cipher.decrypt(record, deletionTokenPlace(userId))
  } catch (error) {
    if (error instanceof SecretRefused) return null
    throw error
  }
}
