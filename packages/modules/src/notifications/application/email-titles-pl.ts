import type { NotificationKind } from '@quaerentor/kernel'

/** The Polish title of a kind in an email's subject and first line, as the website's list says it; task 26.4 writes them all. A kind with none is in English. */
export const POLISH_TITLES: Readonly<Partial<Record<NotificationKind, string>>> = {}
