import { LIBRARY_KIND, type LibraryKind } from './library-terms.js'

/**
 * The form of an address that two entries of one source share: a feed's URL without its fragment, its host in lower case and without `www.`;
 * a feed must be HTTPS; a domain or an outlet's domain in lower case without `www.`, a scheme or a path. Nothing when it cannot be read.
 */
export function normalizedAddress(kind: LibraryKind, address: string): string | undefined {
  const text = address.trim()
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`
  const url = URL.parse(withScheme)
  if (url === null || !['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.')) return undefined
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  if (kind !== LIBRARY_KIND.Feed) return host
  // A feed is read by the guarded requests of the runner, which go to HTTPS only (11.10)
  if (url.protocol !== 'https:') return undefined
  url.hash = ''
  url.hostname = host
  return url.href
}
