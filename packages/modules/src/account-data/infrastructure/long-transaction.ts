/** The time a transaction over everything a user has may take: the store's client ends one after five seconds otherwise. */
export const LONG_TRANSACTION = { timeout: 60_000, maxWait: 10_000 } as const
