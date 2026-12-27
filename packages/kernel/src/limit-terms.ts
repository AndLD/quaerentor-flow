/** The one way to say that a limit of a user has no number (task 13.18): never a very large one. */
export const UNLIMITED = 'unlimited'

/**
 * The length of the sentence that a bot is set up from, in characters (I-227): `default` is what every plan starts with, `max` is the most that any plan,
 * user or preset may have and the most that the API takes of anyone. Unlike the other limits it has no `unlimited`. The contracts and the plans' domain
 * share it from here.
 */
export const SENTENCE_LENGTH = { min: 3, default: 500, max: 4000 } as const

/**
 * The people a bot is shared with at once, counting the invitations that wait (task 22.5): `default` is what the Free plan has, `max` is the most that any
 * plan, user or preset may have. Like the sentence length it has no `unlimited`; 0 shuts sharing.
 */
export const GUESTS_PER_BOT = { min: 0, default: 1, max: 100 } as const

/** A limit: how many, or none that is counted. */
export type Limit = number | typeof UNLIMITED
