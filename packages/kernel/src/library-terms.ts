// The terms of the shared library of sources that the store, the modules and the contracts share (task 11.11).

/** What an entry of the shared library of sources is (product: the library of sources). */
export const LIBRARY_KIND = { Feed: 'feed', Domain: 'domain', Outlet: 'outlet' } as const
export type LibraryKind = (typeof LIBRARY_KIND)[keyof typeof LIBRARY_KIND]

/**
 * Who sees an entry: a private one serves its user's bots alone; a pending one is its user's at once and suggested to others only once
 * several bots use it; an approved one is suggested to every bot; a rejected one stays its user's and is suggested to no one.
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

/** The tags of an entry: its topics, its country, its language and its kind of content. */
export interface LibraryTags {
  readonly topics: readonly string[]
  readonly country: string | null
  readonly language: string | null
  readonly content: string | null
}
