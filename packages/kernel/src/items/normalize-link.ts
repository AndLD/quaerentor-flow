import { DomainRuleViolation } from './domain-rule-violation.js'

// The parameters that only track where a reader came from: two links that differ in them lead to the same story
const TRACKING_PARAMETER = /^(utm_\w+|fbclid|gclid|yclid|mc_cid|mc_eid)$/i

/**
 * The form of a link that two links to the same page share: no scheme, no `www.`, no fragment, no tracking parameters, the other parameters
 * in order, and no trailing slash. A news item is never taken twice with one normalized link.
 */
export function normalizeLink(link: string): string {
  let url: URL
  try {
    url = new URL(link.trim())
  } catch {
    throw new DomainRuleViolation(`"${link}" is not a link`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new DomainRuleViolation(`"${link}" is not a link to a web page`)
  }
  const query = [...url.searchParams]
    .filter(([name]) => !TRACKING_PARAMETER.test(name))
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
    .sort()
    .join('&')
  const path = url.pathname.replace(/\/+$/, '')
  return `${url.host.replace(/^www\./, '')}${path}${query === '' ? '' : `?${query}`}`
}
