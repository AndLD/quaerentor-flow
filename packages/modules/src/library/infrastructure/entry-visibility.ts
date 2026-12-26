import { LIBRARY_VISIBILITY, type LibraryVisibility } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import { ENTRY_WRITE, type EntryWrite } from '../application/entry-write.js'

/**
 * Writes the state of an entry as the admin decided it, and only when the entry still stands in the state that the admin read (I-213): one
 * conditional write, which the database re-checks after a write that came first, so that a mark "private" set in the meantime is never undone.
 * When nothing was written, one more read says why: an entry that became private (or is not there) is `gone`, any other change is `changed`.
 */
export async function writeVisibility(
  database: Pick<Database, 'libraryEntry'>,
  id: string,
  from: LibraryVisibility,
  to: LibraryVisibility,
  at: Date
): Promise<EntryWrite> {
  const { count } = await database.libraryEntry.updateMany({
    where: { id, visibility: from },
    data: { visibility: to, reviewedAt: at, updatedAt: at }
  })
  if (count > 0) return ENTRY_WRITE.Written
  const now = await database.libraryEntry.findUnique({ where: { id }, select: { visibility: true } })
  return now === null || now.visibility === LIBRARY_VISIBILITY.Private ? ENTRY_WRITE.Gone : ENTRY_WRITE.Changed
}
