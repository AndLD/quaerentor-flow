/** What became of a candidate of a run (0.1.0's issue I-11): the stage that judged it last. */
export const CANDIDATE_FATE = {
  /** No stage judged it: the run ended before the links were matched. */
  Found: 'found',
  /** Dropped, as another candidate of the run or a story the bot took before has its link. */
  SameLink: 'same_link',
  /** About the subject of an excluding group. */
  Excluded: 'excluded',
  /** Outside the bot's description, or about none of its topics. */
  OutOfScope: 'out_of_scope',
  /** The model's answer gave no judgement of it. */
  Unjudged: 'unjudged',
  /** Kept by the selection, and the run ended before the grouping by event judged it. */
  Kept: 'kept',
  /** Kept by the selection, and dropped as an event that another candidate or a story taken before reports. */
  SameEvent: 'same_event',
  /** A story of the run. */
  Taken: 'taken'
} as const
export type CandidateFate = (typeof CANDIDATE_FATE)[keyof typeof CANDIDATE_FATE]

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

/** What became of the candidate at one place of a run's order, with the topic the model put a kept one in. */
export interface JudgedCandidate {
  readonly position: number
  readonly fate: CandidateFate
  readonly keptIn?: CandidatePlacement
}

/** A host whose news the selection kept in a bot's runs: in which runs, and in which topics (`topic` or `topic/part`). */
export interface KeptHost {
  readonly host: string
  readonly runIds: readonly string[]
  readonly topics: readonly string[]
}
