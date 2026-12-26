/**
 * What a write of an entry of the library by the admin area came to (I-213). The admin area never shows an entry that its user keeps private, so
 * one that became private between the admin's reading and the write is `gone`, as if it were not there; one that changed in another way, by another
 * admin, is `changed`. Nothing is written in either case.
 */
export const ENTRY_WRITE = {
  Written: 'written',
  Gone: 'gone',
  Changed: 'changed'
} as const
export type EntryWrite = (typeof ENTRY_WRITE)[keyof typeof ENTRY_WRITE]
