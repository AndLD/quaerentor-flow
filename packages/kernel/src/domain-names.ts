import { getDomain } from 'tldts'

/**
 * The domain an outlet is known by (0.1.0's issue I-21): the registrable domain of a host by the public suffix list, its private section
 * included (so `co.ua` or `blogspot.com` is no outlet); a host that has none, such as an address in numbers, in lower case without `www.`.
 */
export function outletDomainOf(host: string): string {
  const name = host.toLowerCase().replace(/^www\./, '')
  return getDomain(name, { allowPrivateDomains: true }) ?? name
}

/**
 * Whether `domain` is one of the blocked names, or under one: a domain and its subdomains, or a whole ending written with its dot, such as
 * `.ru`, which every address that ends so is under (I-94).
 */
export function isBlockedDomain(domain: string, blocked: readonly string[]): boolean {
  const host = domain.toLowerCase().replace(/^www\./, '')
  return blocked.some((name) =>
    name.startsWith('.') ? host.endsWith(name) : host === name || host.endsWith(`.${name}`)
  )
}
