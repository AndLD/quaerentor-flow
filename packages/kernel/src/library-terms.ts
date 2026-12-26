// The terms of the shared library of sources that the store, the modules and the contracts share (task 11.11).

/** What an entry of the shared library of sources is (product: the library of sources). */
export const LIBRARY_KIND = { Feed: 'feed', Domain: 'domain', Outlet: 'outlet' } as const
export type LibraryKind = (typeof LIBRARY_KIND)[keyof typeof LIBRARY_KIND]

/**
 * Who sees an entry: a private one serves its user's bots alone; a pending one is its user's at once and suggested to others only once
 * several users chose it (a copy of a public bot does not count, nor do several bots of one user); an approved one is suggested to every bot; a rejected one stays its user's and is suggested to no one.
 */
export const LIBRARY_VISIBILITY = {
  Private: 'private',
  Pending: 'pending',
  Approved: 'approved',
  Rejected: 'rejected'
} as const
export type LibraryVisibility = (typeof LIBRARY_VISIBILITY)[keyof typeof LIBRARY_VISIBILITY]

/** Whether a feed still answers, by the periodic check. */
export const FEED_STATE = { Answering: 'answering', Dead: 'dead' } as const
export type FeedState = (typeof FEED_STATE)[keyof typeof FEED_STATE]

/** Why an outlet has no feed: the site refused the search's request, none was found, or an admin took it away, and no search brings it back. */
export const FEED_MISSING = { None: 'none', Refused: 'refused', Removed: 'removed' } as const
export type FeedMissing = (typeof FEED_MISSING)[keyof typeof FEED_MISSING]

/** The tags of an entry: its topics, its country, its language and its kind of content. */
export interface LibraryTags {
  readonly topics: readonly string[]
  readonly country: string | null
  readonly language: string | null
  readonly content: string | null
}
