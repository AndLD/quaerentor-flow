/** What became of a candidate of a run: the search found it; the writing stage (11.5) sets the rest. */
export const CANDIDATE_FATE = { Found: 'found' } as const
export type CandidateFate = (typeof CANDIDATE_FATE)[keyof typeof CANDIDATE_FATE]

/** A candidate of a run as its record keeps it. */
export interface CandidateRecord {
  readonly topicId: string
  readonly partId?: string
  readonly query: string
  readonly title: string
  readonly link: string
  readonly source: string
  readonly summary: string
  readonly publishedAt: Date
  readonly foundBy: readonly string[]
  readonly fate: CandidateFate
}
