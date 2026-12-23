import { isIP } from 'node:net'
import { PROXIES_IN_FRONT, type ProxyTrust } from './proxy-trust.js'

/** What a request says of where it comes from. */
export interface AddressedRequest {
  readonly headers: Readonly<Record<string, string | string[] | undefined>>
  readonly socket: { readonly remoteAddress?: string | undefined }
}

/**
 * The network address of a request (I-161). `X-Forwarded-For` is a list that each proxy adds the address it took the request from to, at
 * its end, so only the entries from the end that the trusted proxies wrote are true: what a client put before them is its own word.
 *
 * The header is read only when the connection comes from a trusted proxy; from any other sender (a request that reached the API's
 * port directly) the connection's own address is the answer, whatever the header says. Of the entries, the one that is `hops` places
 * from the connection is the client's: one with a single edge proxy, two with a CDN before it. A header that is shorter than that
 * says only what the nearest proxy knew, so its first entry is taken; an entry that is no address is no answer, and the connection's
 * own is taken.
 */
export function addressOf(
  { headers, socket }: AddressedRequest,
  trust: ProxyTrust = PROXIES_IN_FRONT
): string | undefined {
  const own = socket.remoteAddress
  if (own === undefined || !trust.trusts(own)) {
    return own
  }
  const forwarded = [headers['x-forwarded-for']]
    .flat()
    .flatMap((value) => (value ?? '').split(','))
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
  const client = forwarded.at(Math.max(0, forwarded.length - trust.hops))
  return client !== undefined && isIP(client) !== 0 ? client : own
}
