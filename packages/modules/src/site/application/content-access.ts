import { CONTENT_ACCESS, CONTENT_CATALOG, type ContentAccess, type ContentKey } from '@quaerentor/contracts'

/** What is kept of an entry that an admin switched. */
export interface ContentVisibilityRecord {
  readonly key: ContentKey
  readonly visible: boolean
  readonly changedAt: Date
  readonly changedBy: string | null
}

/**
 * The entries the person who asks may open: the visible ones for everyone; for an admin who may preview, every entry of the catalog, the hidden
 * ones as previews. An entry that is hidden from the person who asks is not named, and one with no record is hidden.
 */
export function accessOf(records: readonly ContentVisibilityRecord[], canPreview: boolean): ContentAccess {
  const visible = new Set(records.filter((record) => record.visible).map((record) => record.key))
  const entries = CONTENT_CATALOG.flatMap(({ key }): ContentAccess['entries'] => {
    if (visible.has(key)) return [{ key, access: CONTENT_ACCESS.Visible }]
    return canPreview ? [{ key, access: CONTENT_ACCESS.Preview }] : []
  })
  return { entries }
}

/** Whether two keys are the same: they are compared as text, so that the catalog may grow past its one entry with no change here. */
export const sameKey = (first: string, second: string): boolean => first === second
