import { type Notifier, NOTIFICATION_KIND } from '@quaerentor/kernel'
import type { ReviewedEntry } from './library-review-store.js'

/** Tells the user who added an entry what the review decided of it; an entry no user added tells nobody. */
export async function tellAuthor(
  notifier: Pick<Notifier, 'tell'>,
  entry: Pick<ReviewedEntry, 'addedBy' | 'name'>,
  approved: boolean
): Promise<void> {
  if (entry.addedBy === null) return
  await notifier.tell(entry.addedBy, {
    kind: approved ? NOTIFICATION_KIND.SourceApproved : NOTIFICATION_KIND.SourceRejected,
    params: { source: entry.name }
  })
}
