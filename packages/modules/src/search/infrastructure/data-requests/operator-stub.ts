import type { OperatorStub } from '../../application/data-requests.js'
import { HttpsGuardedFetcher } from './https-guarded-fetcher.js'

const THIS_MACHINE = ['localhost', '127.0.0.1']

/**
 * The stub that the operator gave a provider over plain HTTP on this machine, or nothing for any other address: an address of a provider is HTTPS and
 * guarded, and any other plain HTTP address stays refused, so that no key leaves the machine unencrypted (the same rule as the check of the users' keys).
 */
export function operatorStubOf(providerAddress: string | undefined): OperatorStub | undefined {
  const url = providerAddress === undefined ? null : URL.parse(providerAddress)
  if (url === null || url.protocol !== 'http:' || !THIS_MACHINE.includes(url.hostname)) return undefined
  return { origin: url.origin, fetcher: new HttpsGuardedFetcher({ plainHttp: true, isForbidden: () => false }) }
}
