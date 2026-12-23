import type { ContentKey } from '@quaerentor/contracts'
import type { ContentVisibilityRecord } from '../domain/content-visibility.js'

export interface ContentVisibilityRepository {
  /** Every entry an admin switched; an entry of the catalog that is not among them is hidden. */
  all(): Promise<ContentVisibilityRecord[]>
  /** Keeps what an admin set, over what was kept of the entry. */
  save(record: ContentVisibilityRecord): Promise<void>
  /** The emails of the admins by their ids, for those whose account is still there. */
  emailsOf(ids: readonly string[]): Promise<ReadonlyMap<string, string | null>>
}

export type { ContentKey }
