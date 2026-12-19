/** An item the web search found, before the run has judged it: everything it carries comes from the search, nothing from the model. */
export interface ItemCandidate {
  readonly title: string
  readonly link: string
  /** The publisher: the host of the link. */
  readonly source: string
  /** The snippet of the item's text; it becomes the summary of the item. */
  readonly summary: string
  readonly publishedAt: Date
  /** The ids of the sources of the search that found it (task 8.1), in the order of the sources file; never empty. */
  readonly foundBy: readonly string[]
}

/** An item as one source gives it, before the answers of the sources are merged and each item knows who found it. */
export type FoundItems = Omit<ItemCandidate, 'foundBy'> & {
  /** The id that names its finder in `foundBy` when that is a part of the source rather than the source: `rss:<domain>`, an outlet's feed (8.3). */
  readonly finder?: string
}
