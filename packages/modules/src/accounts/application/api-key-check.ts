import type { ApiKeyProvider } from '@quaerentor/contracts'

/** What a provider says of a key that is being saved. */
export const API_KEY_VERDICT = {
  Valid: 'valid',
  Refused: 'refused',
  QuotaUsedUp: 'quota_used_up',
  /** The provider does not answer, or answers what says nothing of the key. */
  Unavailable: 'unavailable'
} as const
export type ApiKeyVerdict = (typeof API_KEY_VERDICT)[keyof typeof API_KEY_VERDICT]

/** Asks a provider whether a key works, by its cheapest request. It never throws: an error of a request could name the key. */
export interface ApiKeyCheck {
  verdictOf(provider: ApiKeyProvider, key: string): Promise<ApiKeyVerdict>
}
