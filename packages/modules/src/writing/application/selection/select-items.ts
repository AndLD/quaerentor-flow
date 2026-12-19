import type { NewsCandidate } from '@quaerentor/kernel'
import type { SearchCriteria } from '../../domain/search-criteria.js'
import type { SelectedCandidate } from '../../domain/selected-candidate.js'
import { SelectionVerdict } from '../../domain/selection-verdict.js'
import { summaryOfCorrections } from '../answer-corrections.js'
import { LanguageModelFailed } from '../language-model-failed.js'
import type { LanguageModel } from '../language-model.js'
import { SELECTION_INSTRUCTION, selectionInput } from '../prompts.js'
import { readSelectionAnswer, selectionAnswerSchema } from './selection-answer.js'

/** A candidate left out because it is about an excluding topic, with the group of that topic. */
export interface ExcludedCandidate {
  readonly candidate: NewsCandidate
  readonly group: string
}

/** What the selection made of the candidates, each list in the order of the candidates. */
export interface Selection {
  readonly kept: readonly SelectedCandidate[]
  readonly excluded: readonly ExcludedCandidate[]
  readonly outOfScope: readonly NewsCandidate[]
  /** The candidates the answer left without a judgement (I-29): nothing is known of them, so they are not taken. */
  readonly unjudged: readonly NewsCandidate[]
}

/** The part of the logger the selection writes to. */
export interface SelectNewsLog {
  warn(fields: object, message: string): void
}

/**
 * Selects the news (task 3.4, design record 0001): one request to the model judges every candidate against the criteria, keeps the ones in
 * scope that are not about an excluding topic, and gives each kept one a topic of the list and an importance. The model sees a short
 * reference of each candidate, never its link, and writes nothing that the run takes into a news item but the topic and the importance.
 */
export class SelectNews {
  constructor(
    private readonly model: LanguageModel,
    private readonly log: SelectNewsLog
  ) {}

  /** The selection of `candidates`; no request when there are none. Throws `LanguageModelFailed` when the model gives no usable answer. */
  async select(candidates: readonly NewsCandidate[], criteria: SearchCriteria): Promise<Selection> {
    if (candidates.length === 0) {
      return { kept: [], excluded: [], outOfScope: [], unjudged: [] }
    }
    const byRef = new Map(candidates.map((candidate, index) => [`c${String(index + 1)}`, candidate]))
    const answer = await this.model.generateStructured({
      instruction: SELECTION_INSTRUCTION,
      input: selectionInput(criteria, byRef),
      answer: selectionAnswerSchema(byRef, criteria),
      secondModelOnRefusal: true
    })
    const { judgements, unjudged, corrections, refusal } = readSelectionAnswer(answer, byRef, criteria)
    if (refusal !== undefined) {
      throw new LanguageModelFailed(`the selection answer is refused: ${refusal}`)
    }
    if (corrections.length > 0) {
      this.log.warn(
        { candidates: byRef.size, unjudged: unjudged.length, ...summaryOfCorrections(corrections) },
        'the selection answer was corrected'
      )
    }
    const order = (candidate: NewsCandidate): number => candidates.indexOf(candidate)
    const inOrder = [...judgements].sort((a, b) => order(a.candidate) - order(b.candidate))
    const selection = {
      kept: [] as SelectedCandidate[],
      excluded: [] as ExcludedCandidate[],
      outOfScope: [] as NewsCandidate[],
      unjudged
    }
    for (const judgement of inOrder) {
      switch (judgement.verdict) {
        case SelectionVerdict.Keep:
          selection.kept.push({
            candidate: judgement.candidate,
            placement: judgement.placement,
            importance: judgement.importance
          })
          break
        case SelectionVerdict.Excluded:
          selection.excluded.push({ candidate: judgement.candidate, group: judgement.group })
          break
        case SelectionVerdict.OutOfScope:
          selection.outOfScope.push(judgement.candidate)
          break
      }
    }
    return selection
  }
}
