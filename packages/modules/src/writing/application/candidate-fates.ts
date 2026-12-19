import type { ItemCandidate } from '@quaerentor/kernel'
import { CANDIDATE_FATE, type JudgedCandidate } from '../../runs/index.js'
import type { SelectedCandidate } from '../domain/selected-candidate.js'
import type { Selection } from './selection/select-items.js'

/**
 * The fate of every candidate of one run (0.1.0's issue I-11), told step by step: each step judges the candidates it was given, so a run that
 * ends early keeps the fate each candidate had reached. The steps pass the candidates on as the same objects, which is how one is known.
 */
export class CandidateFates {
  private readonly judged = new Map<ItemCandidate, Omit<JudgedCandidate, 'position'>>()

  constructor(private readonly candidates: readonly ItemCandidate[]) {}

  /** Every candidate but those of `unknown` has a link that another candidate, or a story taken before, has. */
  linksMatched(unknown: readonly ItemCandidate[]): void {
    const left = new Set(unknown)
    for (const candidate of this.candidates) {
      if (!left.has(candidate)) this.judged.set(candidate, { fate: CANDIDATE_FATE.SameLink })
    }
  }

  selected({ kept, excluded, outOfScope, unjudged }: Selection): void {
    for (const selected of kept) this.judgeKept(selected, CANDIDATE_FATE.Kept)
    for (const { candidate, group } of excluded) {
      this.judged.set(candidate, { fate: CANDIDATE_FATE.Excluded, excludedGroup: group })
    }
    for (const candidate of outOfScope) this.judged.set(candidate, { fate: CANDIDATE_FATE.OutOfScope })
    for (const candidate of unjudged) this.judged.set(candidate, { fate: CANDIDATE_FATE.Unjudged })
  }

  /** The kept candidates that are not among the stories report an event that another one, or a story taken before, reports. */
  deduplicated(kept: readonly SelectedCandidate[], stories: readonly SelectedCandidate[]): void {
    const taken = new Set(stories.map(({ candidate }) => candidate))
    for (const selected of kept) {
      this.judgeKept(selected, taken.has(selected.candidate) ? CANDIDATE_FATE.Taken : CANDIDATE_FATE.SameEvent)
    }
  }

  /** The candidates judged so far, by their places in the run's order. */
  records(): JudgedCandidate[] {
    return this.candidates.flatMap((candidate, position) => {
      const judgement = this.judged.get(candidate)
      return judgement === undefined ? [] : [{ position, ...judgement }]
    })
  }

  private judgeKept({ candidate, placement, importance }: SelectedCandidate, fate: JudgedCandidate['fate']): void {
    const { topicId, partId } = placement
    this.judged.set(candidate, { fate, importance, keptIn: { topicId, ...(partId !== undefined && { partId }) } })
  }
}
