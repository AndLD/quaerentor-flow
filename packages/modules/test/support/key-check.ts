import type { ApiKeyCheck, ApiKeyVerdict } from '../../src/accounts/index.js'

/** A provider that says the same of every key. */
export const keysAre = (verdict: ApiKeyVerdict = 'valid'): ApiKeyCheck => ({
  verdictOf: () => Promise.resolve(verdict)
})
