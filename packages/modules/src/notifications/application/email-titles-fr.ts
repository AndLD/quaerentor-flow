import type { NotificationKind } from '@quaerentor/kernel'

/** The French title of a kind in an email's subject and first line, as the website's list says it; task 26.2 writes them all. A kind with none is in English. */
export const FRENCH_TITLES: Readonly<Partial<Record<NotificationKind, string>>> = {}
