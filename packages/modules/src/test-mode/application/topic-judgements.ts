import type { TopicRefusal, TopicRefusalKind, TopicRefusals } from '@quaerentor/contracts'

/** A judgement of a user's settings; `refused` is null while it is being made. */
export interface TopicJudgement {
  readonly refused: boolean | null
  readonly kind: TopicRefusalKind | null
  readonly topic: string | null
  readonly reported: boolean
}

/** What a judgement came to. */
export type TopicVerdict =
  { readonly refused: false } | { readonly refused: true; readonly kind: TopicRefusalKind; readonly topic: string }

/** The refusal that a judgement shows its user, or nothing where it refuses nothing. */
export const refusalOf = (judgement: TopicJudgement | null): TopicRefusal | undefined =>
  judgement?.refused === true && judgement.kind !== null
    ? { kind: judgement.kind, topic: judgement.topic ?? '', reported: judgement.reported }
    : undefined

/**
 * A judgement is kept for the settings it was made for. A refusal of the model's provider alone lapses after a day: it may come from what a
 * search found and not from the settings.
 */
export interface TopicJudgements {
  find(userId: string, settingsHash: string, at: Date): Promise<TopicJudgement | null>
  /** How many judgements the user has had in the rolling 24 hours before `at`. */
  countSince(userId: string, at: Date): Promise<number>
  /**
   * The judgement of the settings, taking one of the user's judgements of the day for it where there is none yet; null when the day's are
   * used up. Counted and taken as one, so that runs of two bots never pass the limit.
   */
  claim(userId: string, settingsHash: string, at: Date, limit: number): Promise<TopicJudgement | null>
  decide(userId: string, settingsHash: string, verdict: TopicVerdict, at: Date): Promise<void>
  /** Keeps that the user says the refusal is wrong. */
  report(userId: string, settingsHash: string, at: Date): Promise<void>
  /** Every refusal counted by kind, with the newest reported ones. */
  refusals(): Promise<TopicRefusals>
}
