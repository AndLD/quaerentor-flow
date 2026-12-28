import type { ReaderInvitationPage } from '@quaerentor/contracts'
import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'
import { visitorAddressHeaders } from '@/lib/api/visitor-address'

/** What the code of an address stands for: a working link, one that opens nothing (cancelled, unknown or malformed, alike), or an address that asks too often. */
export type OpenedLink =
  | { readonly kind: 'working'; readonly link: ReaderInvitationPage }
  | { readonly kind: 'ended' }
  | { readonly kind: 'busy' }

const TOO_MANY = 429
const REFUSED = new Set([400, 404])

/**
 * The link that a code opens, asked of the API on the server as a visitor with no session, for the address of the visitor's own request (I-198).
 * The code goes in the body, so that no log of a proxy holds it. Any answer that is not a working link or a request to wait is "ended", the same
 * for every reason, so that the page tells nothing of why.
 */
export async function readReaderInvitation(code: string): Promise<OpenedLink> {
  const api = createApiClient({
    baseUrl: readWebEnvironment().API_URL,
    headers: await visitorAddressHeaders(),
    cache: 'no-store'
  })
  const { data, response } = await api.POST('/reader-invitations/open', { body: { code } })
  if (data !== undefined) return { kind: 'working', link: data }
  if (response.status === TOO_MANY) return { kind: 'busy' }
  if (REFUSED.has(response.status)) return { kind: 'ended' }
  throw new Error(`The API answered ${String(response.status)} to the reading of an invitation link`)
}
