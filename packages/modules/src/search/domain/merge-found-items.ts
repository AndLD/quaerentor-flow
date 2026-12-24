import type { FoundItems, ItemCandidate } from '@quaerentor/kernel'
import { isBlockedDomain, normalizeLink } from '@quaerentor/kernel'
import { RussiaRule } from './russia-rule.js'

/** What one source answered to one query. */
export interface SourceAnswer {
  readonly sourceId: string
  readonly found: readonly FoundItems[]
}

/**
 * The candidates of one query from the answers of its sources (task 8.1): one candidate for each normalized link, the first source's, with the
 * ids of every source that found the link in `foundBy`, in the order of the answers; an item that names its own finder (an outlet's feed,
 * task 8.3) counts under that id rather than its source's. A candidate from a blocked domain is dropped, then one that the option to leave out
 * the media of Russia drops (I-94, by `russia`, which counts them); one whose
 * link is not a link to a web page is kept as it is, for the same-link check to drop.
 */
export function mergeFoundItems(
  answers: readonly SourceAnswer[],
  blocked: readonly string[],
  russia: RussiaRule = RussiaRule.off()
): ItemCandidate[] {
  const byLink = new Map<string, { found: Omit<ItemCandidate, 'foundBy'>; foundBy: string[] }>()
  const merged: { found: Omit<ItemCandidate, 'foundBy'>; foundBy: string[] }[] = []
  for (const answer of answers) {
    for (const { finder, ...item } of answer.found) {
      if (isBlockedDomain(item.source, blocked)) {
        continue
      }
      if (russia.leavesOut({ ...item, finder })) {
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
