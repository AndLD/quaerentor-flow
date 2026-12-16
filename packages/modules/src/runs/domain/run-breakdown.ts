import { CANDIDATE_FATE, type CandidateFate } from '@quaerentor/kernel'

/** What the breakdown reads of one candidate of a run. */
export interface BrokenDownCandidate {
  /** The topic, and its part, whose search found it. */
  readonly topicId: string
  readonly partId?: string
  readonly fate: CandidateFate
  readonly excludedGroup?: string
  readonly foundBy: readonly string[]
}

/** The counts of a breakdown, in the order a run drops candidates. */
export interface BreakdownCounts {
  readonly found: number
  readonly sameLinks: number
  readonly outOfScope: number
  readonly excluded: number
  readonly unjudged: number
  /** Kept by the selection: the same events and the taken ones among them. */
  readonly kept: number
  readonly sameEvents: number
  readonly taken: number
}

/** What became of the candidates that the search of one topic found in a run (0.1.0's issue I-11). */
export interface TopicCounts extends BreakdownCounts {
  readonly topicId: string
  readonly partId?: string
  /** How many of the excluded ones each excluding group dropped, by group in the order the groups first appear. */
  readonly byGroup: ReadonlyMap<string, number>
  /** How many candidates each source found, in the order the sources first appear; one that two sources found counts for both. */
  readonly bySource: ReadonlyMap<string, number>
}

type Count = keyof BreakdownCounts

/** The counts a candidate of each fate adds to its topic, besides being found. */
const COUNTED: Readonly<Record<CandidateFate, readonly Count[]>> = {
  [CANDIDATE_FATE.Found]: [],
  [CANDIDATE_FATE.SameLink]: ['sameLinks'],
  [CANDIDATE_FATE.Excluded]: ['excluded'],
  [CANDIDATE_FATE.OutOfScope]: ['outOfScope'],
  [CANDIDATE_FATE.Unjudged]: ['unjudged'],
  [CANDIDATE_FATE.Kept]: ['kept'],
  [CANDIDATE_FATE.SameEvent]: ['kept', 'sameEvents'],
  [CANDIDATE_FATE.Taken]: ['kept', 'taken']
}

interface Tally {
  readonly topicId: string
  readonly partId?: string
  readonly counts: Record<Count, number>
  readonly byGroup: Map<string, number>
  readonly bySource: Map<string, number>
}

const newTally = ({ topicId, partId }: BrokenDownCandidate): Tally => ({
  topicId,
  ...(partId !== undefined && { partId }),
  counts: {
    found: 0,
    sameLinks: 0,
    outOfScope: 0,
    excluded: 0,
    unjudged: 0,
    kept: 0,
    sameEvents: 0,
    taken: 0
  },
  byGroup: new Map(),
  bySource: new Map()
})

const countIn = (tally: Map<string, number>, key: string): void => {
  tally.set(key, (tally.get(key) ?? 0) + 1)
}

/** The breakdown of a run by the topic whose search found each candidate, in the order the run found the topics' candidates. */
export function breakdownOf(candidates: readonly BrokenDownCandidate[]): TopicCounts[] {
  const byTopic = new Map<string, Tally>()
  for (const candidate of candidates) {
    const key = JSON.stringify([candidate.topicId, candidate.partId])
    const tally = byTopic.get(key) ?? newTally(candidate)
    tally.counts.found += 1
    for (const count of COUNTED[candidate.fate]) tally.counts[count] += 1
    if (candidate.excludedGroup !== undefined) countIn(tally.byGroup, candidate.excludedGroup)
    for (const source of candidate.foundBy) countIn(tally.bySource, source)
    byTopic.set(key, tally)
  }
  return [...byTopic.values()].map(({ counts, ...tally }) => ({ ...tally, ...counts }))
}
