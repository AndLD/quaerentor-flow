import type { NotificationKind } from '@quaerentor/kernel'

/** The German title of a kind in an email's subject and first line, as the website's list says it; task 26.3 writes them all. A kind with none is in English. */
export const GERMAN_TITLES: Readonly<Partial<Record<NotificationKind, string>>> = {}
