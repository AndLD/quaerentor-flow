import {
  FEED_STATE,
  type FeedState,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  type LibraryKind,
  type LibraryTags,
  type LibraryVisibility
} from '@quaerentor/kernel'

/** An entry of the shared library, with the number of bots that use it and of the users who chose it. */
export interface LibraryEntry {
  readonly id: string
  readonly kind: LibraryKind
  readonly address: string
  readonly name: string
  readonly visibility: LibraryVisibility
  /** The user who added it; none for an entry an admin added. */
  readonly addedBy: string | null
  readonly tags: LibraryTags | null
  readonly feedState: FeedState | null
  readonly failedChecks: number
  /** Every bot that uses it, the copies of public bots too: what a source's privacy and the admin's pages ask for. */
  readonly botsUsing: number
  /** The different users who use it in a bot of theirs that is no copy of a public bot (I-206): the number the suggestions go by. */
  readonly usersChosen: number
}

/** The different users who must have chosen a pending entry before it is suggested to others (product: several users). */
export const SUGGESTED_AFTER_USERS = 3

/** The checks in a row a feed may miss before it is marked dead. */
export const DEAD_AFTER_FAILED_CHECKS = 3

/** Whether a user sees an entry: their own always, another's only when it is suggested. */
export function isVisibleTo(entry: LibraryEntry, userId: string): boolean {
  return entry.addedBy === userId || isSuggested(entry)
}

/** Whether a user's bot may use an entry: any that is not private (a user who adds a public address gets its one entry), and their own. */
export function isUsableBy(entry: LibraryEntry, userId: string): boolean {
  return entry.visibility !== LIBRARY_VISIBILITY.Private || entry.addedBy === userId
}

/**
 * Whether an entry is suggested to every bot: approved by an admin, or pending and chosen by several users (a copy of a public bot is not a choice, and several bots of one user are one); never a private or a rejected one,
 * nor a feed the check marked dead.
 */
export function isSuggested(entry: LibraryEntry): boolean {
  if (entry.feedState === FEED_STATE.Dead) return false
  if (entry.visibility === LIBRARY_VISIBILITY.Approved) return true
  return entry.visibility === LIBRARY_VISIBILITY.Pending && entry.usersChosen >= SUGGESTED_AFTER_USERS
}

/** The visibility of an entry a user adds: private when they ask, else pending until an admin reviews it. */
export const visibilityOfAdded = (isPrivate: boolean): LibraryVisibility =>
  isPrivate ? LIBRARY_VISIBILITY.Private : LIBRARY_VISIBILITY.Pending

/** A feed's state after a check: dead after the missed checks in a row, answering again at the first answer. */
export function afterCheck(
  entry: Pick<LibraryEntry, 'failedChecks'>,
  answered: boolean
): {
  readonly feedState: FeedState
  readonly failedChecks: number
} {
  if (answered) return { feedState: FEED_STATE.Answering, failedChecks: 0 }
  const failedChecks = entry.failedChecks + 1
  return { feedState: failedChecks >= DEAD_AFTER_FAILED_CHECKS ? FEED_STATE.Dead : FEED_STATE.Answering, failedChecks }
}

/**
 * The form of an address that two entries of one source share: a feed's URL without its fragment, its host in lower case and without `www.`;
 * a feed must be HTTPS; a domain or an outlet's domain in lower case without `www.`, a scheme or a path. Nothing when it cannot be read.
 */
export function normalizedAddress(kind: LibraryKind, address: string): string | undefined {
  const text = address.trim()
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`
  const url = URL.parse(withScheme)
  if (url === null || !['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.')) return undefined
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  if (kind !== LIBRARY_KIND.Feed) return host
  // A feed is read by the guarded requests of the runner, which go to HTTPS only (11.10)
  if (url.protocol !== 'https:') return undefined
  url.hash = ''
  url.hostname = host
  return url.href
}
