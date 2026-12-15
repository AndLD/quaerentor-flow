import type { FoundNews, NewsCandidate } from '@quaerentor/kernel'
import { isBlockedDomain } from './news-source.js'
import { normalizeLink } from '@quaerentor/kernel'

/** What one source answered to one query. */
export interface SourceAnswer {
  readonly sourceId: string
  readonly found: readonly FoundNews[]
}

/**
 * The candidates of one query from the answers of its sources (task 8.1): one candidate for each normalized link, the first source's, with the
 * ids of every source that found the link in `foundBy`, in the order of the answers; an item that names its own finder (an outlet's feed,
 * task 8.3) counts under that id rather than its source's. A candidate from a blocked domain is dropped; one whose
 * link is not a link to a web page is kept as it is, for the same-link check to drop.
 */
export function mergeFoundNews(answers: readonly SourceAnswer[], blocked: readonly string[]): NewsCandidate[] {
  const byLink = new Map<string, { found: Omit<NewsCandidate, 'foundBy'>; foundBy: string[] }>()
  const merged: { found: Omit<NewsCandidate, 'foundBy'>; foundBy: string[] }[] = []
  for (const answer of answers) {
    for (const { finder, ...item } of answer.found) {
      if (isBlockedDomain(item.source, blocked)) {
        continue
      }
      const sourceId = finder ?? answer.sourceId
      const key = normalizedOrNone(item.link)
      const known = key === undefined ? undefined : byLink.get(key)
      if (known === undefined) {
        const entry = { found: item, foundBy: [sourceId] }
        merged.push(entry)
        if (key !== undefined) {
          byLink.set(key, entry)
        }
      } else if (!known.foundBy.includes(sourceId)) {
        known.foundBy.push(sourceId)
      }
    }
  }
  return merged.map(({ found, foundBy }) => ({ ...found, foundBy }))
}

function normalizedOrNone(link: string): string | undefined {
  try {
    return normalizeLink(link)
  } catch {
    // normalizeLink throws only a DomainRuleViolation, for a text that is not a link to a web page
    return undefined
  }
}
