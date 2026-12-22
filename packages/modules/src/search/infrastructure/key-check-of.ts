import { type KeyRequests, type ProviderAddresses, ProviderKeyCheck } from '../../accounts/index.js'
import { HttpsGuardedFetcher } from './data-requests/https-guarded-fetcher.js'

const THIS_MACHINE = ['localhost', '127.0.0.1']

/** A stub of the operator's on this machine, given over plain HTTP: the only address that is let past the guard of addresses. */
const isLocalStub = ({ protocol, hostname }: URL): boolean => protocol === 'http:' && THIS_MACHINE.includes(hostname)

/**
 * The check of the users' keys with their providers, sent by the guarded requests (11.10). A provider's own address is HTTPS and guarded;
 * any other plain HTTP address is refused, so that no key leaves the machine unencrypted.
 */
export function keyCheckOf(addresses: ProviderAddresses): ProviderKeyCheck {
  const guarded = new HttpsGuardedFetcher()
  const local = new HttpsGuardedFetcher({ plainHttp: true, isForbidden: () => false })
  const requests: KeyRequests = { send: (step) => (isLocalStub(step.url) ? local : guarded).send(step) }
  return new ProviderKeyCheck(requests, addresses)
}
