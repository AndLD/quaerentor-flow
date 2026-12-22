/** The one way to say that a limit of a user has no number (task 13.18): never a very large one. */
export const UNLIMITED = 'unlimited'

/** A limit: how many, or none that is counted. */
export type Limit = number | typeof UNLIMITED
