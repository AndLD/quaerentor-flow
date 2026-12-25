import { secretCleaner } from '@quaerentor/kernel'

const clean = secretCleaner()

/** An address of a source of the library without what may hold a key: the userinfo, the query and the fragment. The library shows it to everyone already. */
export function publicAddress(address: string): string {
  const url = URL.parse(address)
  if (url === null) return clean(address)
  return `${url.protocol}//${url.host}${url.pathname === '/' ? '' : url.pathname}`
}
