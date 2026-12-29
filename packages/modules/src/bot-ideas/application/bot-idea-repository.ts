import type { BotIdea, BotLanguage } from '@quaerentor/contracts'
import type { IdeaWindow } from './idea-window.js'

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

/** The most requests of a user in their window of 24 hours, and of all users together on the service's keys in the rolling 24 hours. */
export interface IdeaLimits {
  readonly ideasPerUserADay: number
  readonly ideasADay: number
}

/** Why no request is taken: the user's requests of the day are used up, or the service's. */
export const IDEA_FULL = { User: 'user', Service: 'service' } as const
export type IdeaFull = (typeof IDEA_FULL)[keyof typeof IDEA_FULL]

/** Where a user stands: their window (I-237) and whether the service's day is used up. */
export interface IdeaStanding extends IdeaWindow {
  /** The service's requests of the rolling 24 hours on its own keys are used up. */
  readonly serviceFull: boolean
}

export interface BotIdeaRepository {
  /**
   * Keeps a request, counted and kept as one so that requests at once never pass a limit; the ones older than a day are deleted, whose
   * sentences are not kept longer and which count no more. The first request of a window opens it.
   */
  add(idea: StoredIdea, at: Date, limits: IdeaLimits): Promise<IdeaFull | null>
  /** Where the user stands at `at`, counted as `add` counts. */
  standing(userId: string, at: Date, limits: IdeaLimits): Promise<IdeaStanding>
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
