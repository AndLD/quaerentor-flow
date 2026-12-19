import { CANDIDATE_FATE, type CandidateFate } from '@quaerentor/kernel'

export { CANDIDATE_FATE, type CandidateFate }

/** The fates of a candidate that the selection kept. */
export const KEPT_FATES: readonly CandidateFate[] = [
  CANDIDATE_FATE.Kept,
  CANDIDATE_FATE.SameEvent,
  CANDIDATE_FATE.Taken
]

/** A topic of the bot, and its part when the topic has parts. */
export interface CandidatePlacement {
  readonly topicId: string
  readonly partId?: string
}

/** A candidate of a run as its record keeps it. */
export interface CandidateRecord extends CandidatePlacement {
  readonly query: string
  readonly title: string
  readonly link: string
  readonly source: string
  readonly summary: string
  readonly publishedAt: Date
  readonly foundBy: readonly string[]
  readonly fate: CandidateFate
}

/** What the judging of a candidate added to it: the topic and the importance of a kept one, the group of an excluded one. */
export interface CandidateJudgement {
  readonly keptIn?: CandidatePlacement
  /** The model's importance of a kept candidate. */
  readonly importance?: number
  /** The excluding group that dropped an excluded candidate. */
  readonly excludedGroup?: string
}

/** A candidate as its record is read back: with what its judging added, none in a run recorded before it was kept. */
export interface JudgedCandidateRecord extends CandidateRecord, CandidateJudgement {}

/** What became of the candidate at one place of a run's order. */
export interface JudgedCandidate extends CandidateJudgement {
  readonly position: number
  readonly fate: CandidateFate
}

/** A host whose items the selection kept in a bot's runs: in which runs, and in which topics (`topic` or `topic/part`). */
export interface KeptHost {
  readonly host: string
  readonly runIds: readonly string[]
  readonly topics: readonly string[]
}
