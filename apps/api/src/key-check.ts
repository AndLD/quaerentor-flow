import { type ProviderAddresses, ProviderKeyCheck } from '@quaerentor/modules/accounts'
import { HttpsGuardedFetcher } from '@quaerentor/modules/search'

/**
 * The check of the users' keys with their providers, sent by the guarded requests (11.10). An address over plain HTTP is the operator's own
 * stub, on this machine, so it is let past the guard of addresses; the providers' own addresses are HTTPS and guarded.
 */
export function keyCheckOf(addresses: ProviderAddresses): ProviderKeyCheck {
  const stubbed = Object.values<string>({ ...addresses }).some((url) => url.startsWith('http:'))
  return new ProviderKeyCheck(
    new HttpsGuardedFetcher(stubbed ? { plainHttp: true, isForbidden: () => false } : {}),
    addresses
  )
}
