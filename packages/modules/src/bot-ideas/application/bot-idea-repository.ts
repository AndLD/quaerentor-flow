import type { BotIdea, BotLanguage } from '@quaerentor/contracts'

/** What an idea came to, as it is kept: everything of the answer but what the request gave. */
export type IdeaOutcome = Pick<BotIdea, 'state' | 'proposal' | 'question' | 'refusal'>

/** A request of the model for a proposal of a bot. */
export interface NewIdea {
  readonly userId: string
  readonly sentence: string
  readonly language?: BotLanguage | undefined
  /** The user's own key is spent, else the service's. */
  readonly ownKey: boolean
  /** The most topics the user's plan allows a bot. */
  readonly maxTopics: number
}

export interface StoredIdea extends NewIdea {
  readonly id: string
}

/** The most requests in the rolling 24 hours: of one user, and of all users together on the service's keys. */
export interface IdeaLimits {
  readonly ideasPerUserADay: number
  readonly ideasADay: number
}

/** Why no request is taken: the user's requests of the day are used up, or the service's. */
export const IDEA_FULL = { User: 'user', Service: 'service' } as const
export type IdeaFull = (typeof IDEA_FULL)[keyof typeof IDEA_FULL]

export interface BotIdeaRepository {
  /**
   * Keeps a request, counted and kept as one so that requests at once never pass a limit; the ones older than a day are deleted, whose
   * sentences are not kept longer and which count no more.
   */
  add(idea: StoredIdea, at: Date, limits: IdeaLimits): Promise<IdeaFull | null>
  /** The user's idea, or null. */
  find(userId: string, id: string): Promise<BotIdea | null>
  /**
   * Takes the request that the model is still to answer, once: null where there is none, or another delivery of its job took it, so that the
   * model is never asked twice about one request.
   */
  take(id: string): Promise<StoredIdea | null>
  decide(id: string, outcome: IdeaOutcome): Promise<void>
  /** Deletes the requests a day old and older at `at`. */
  prune(at: Date): Promise<void>
}
