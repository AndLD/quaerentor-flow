import { normalizeLink } from './normalize-link.js'

/** An item with the normalized form of its link. */
export interface LinkedItem<Item> {
  readonly item: Item
  readonly normalizedLink: string
}

/**
 * The first item of each normalized link, in order, each with its normalized link: two links that differ only in the scheme, `www.`, the
 * fragment, tracking parameters or a trailing slash are one story. An item whose link is not a link to a web page is left out, since no news
 * item can be taken with it.
 */
export function uniqueByLink<Item extends { readonly link: string }>(items: readonly Item[]): LinkedItem<Item>[] {
  const seen = new Set<string>()
  const unique: LinkedItem<Item>[] = []
  for (const item of items) {
    const normalizedLink = normalizedOrNone(item.link)
    if (normalizedLink !== undefined && !seen.has(normalizedLink)) {
      seen.add(normalizedLink)
      unique.push({ item, normalizedLink })
    }
  }
  return unique
}

function normalizedOrNone(link: string): string | undefined {
  try {
    return normalizeLink(link)
  } catch {
    // normalizeLink throws only a DomainRuleViolation, for a text that is not a link to a web page
    return undefined
  }
}
