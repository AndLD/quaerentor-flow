import type { NewsCandidate } from '@quaerentor/kernel'
import { uniqueByLink } from '@quaerentor/kernel'
import type { NewsItemRepository } from '../news-item-repository.js'

/**
 * Takes each link once (task 3.5, design record 0001): of the candidates that share a normalized link, the first one stays, and a candidate
 * whose link a stored item has is dropped. This runs before the model sees any candidate, so the links are matched exactly.
 */
export class DropKnownLinks {
  constructor(private readonly items: Pick<NewsItemRepository, 'storedLinks'>) {}

  /** The candidates with a link of their own that no stored item has, in order. Throws `StoreFailed` when the store cannot be read. */
  async drop(candidates: readonly NewsCandidate[]): Promise<NewsCandidate[]> {
    const unique = uniqueByLink(candidates)
    if (unique.length === 0) {
      return []
    }
    const stored = await this.items.storedLinks(unique.map(({ normalizedLink }) => normalizedLink))
    return unique.filter(({ normalizedLink }) => !stored.has(normalizedLink)).map(({ item }) => item)
  }
}
