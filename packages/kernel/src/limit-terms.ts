/** The one way to say that a limit of a user has no number (task 13.18): never a very large one. */
export const UNLIMITED = 'unlimited'

/**
 * The length of the sentence that a bot is set up from, in characters (I-227): `default` is what every plan starts with, `max` is the most that any plan,
 * user or preset may have and the most that the API takes of anyone. Unlike the other limits it has no `unlimited`. The contracts and the plans' domain
 * share it from here.
 */
export const SENTENCE_LENGTH = { min: 3, default: 500, max: 4000 } as const

/** A limit: how many, or none that is counted. */
export type Limit = number | typeof UNLIMITED
