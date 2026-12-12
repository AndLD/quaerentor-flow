// The blocks of a written post, which the writing hands to the publishing (record 0002: the two stages of a run).

/** The kinds of the blocks of a post. */
export const PostBlockKind = {
  /** Lines shown as they are: the header, the summary (one line in a quote), the footer. */
  Lines: 'lines',
  /** A topic: its heading, then its lines in one collapsed quote. */
  Quote: 'quote'
} as const
export type PostBlockKind = (typeof PostBlockKind)[keyof typeof PostBlockKind]

/** One block of a post, in Telegram's HTML; the lines are kept apart so that a long post can be split between them. */
export type PostBlock =
  | { readonly kind: typeof PostBlockKind.Lines; readonly lines: readonly string[] }
  | { readonly kind: typeof PostBlockKind.Quote; readonly heading: string; readonly lines: readonly string[] }
