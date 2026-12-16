import type { SelectedCandidate } from '../../domain/selected-candidate.js'
import { storyItemOf } from '../../domain/story-item.js'
import type { TimeWindow } from '@quaerentor/kernel'
import { summaryOfCorrections } from '../answer-corrections.js'
import { LanguageModelFailed } from '../language-model-failed.js'
import type { LanguageModel } from '../language-model.js'
import type { NewsItemRepository } from '../news-item-repository.js'
import { EVENT_INSTRUCTION, eventInput } from '../prompts.js'
import { eventAnswerSchema, readEventAnswer } from './event-answer.js'

/** How far before the window's start the stored items are compared with the new ones: three times the look-back limit (design record 0001). */
const STORED_LOOK_BACK_MS = 72 * 60 * 60 * 1000

/** The part of the logger the grouping writes to. */
export interface DeduplicateEventsLog {
  warn(fields: object, message: string): void
}

/**
 * Takes each event once (task 3.5, design record 0001): one request to the model groups the kept candidates by the event they report, and
 * names the stored item of the same event when there is one. An event with a stored item takes nothing; any other event becomes one story,
 * the candidate that `storyItemOf` picks.
 */
export class DeduplicateEvents {
  constructor(
    private readonly model: LanguageModel,
    private readonly items: Pick<NewsItemRepository, 'publishedSince'>,
    private readonly log: DeduplicateEventsLog
  ) {}

  /**
   * The stories of `selected`, a candidate each, in the order of `selected`; no request when there are none. Throws `LanguageModelFailed`
   * when the model gives no usable answer, and `StoreFailed` when the store cannot be read.
   */
  async deduplicate(selected: readonly SelectedCandidate[], window: TimeWindow): Promise<SelectedCandidate[]> {
    if (selected.length === 0) {
      return []
    }
    const since = new Date(window.from.getTime() - STORED_LOOK_BACK_MS)
    const stored = (await this.items.publishedSince(since)).filter(
      (item) => item.publishedAt.getTime() < window.to.getTime()
    )
    const byRef = new Map(selected.map((candidate, index) => [`n${String(index + 1)}`, candidate]))
    const storedByRef = new Map(stored.map((item, index) => [`s${String(index + 1)}`, item]))
    const storedRefs = new Set(storedByRef.keys())
    const answer = await this.model.generateStructured({
      instruction: EVENT_INSTRUCTION,
      input: eventInput(byRef, storedByRef),
      answer: eventAnswerSchema(byRef, storedRefs),
      secondModelOnRefusal: true
    })
    const { events, corrections, refusal } = readEventAnswer(answer, byRef, storedRefs)
    if (refusal !== undefined) {
      throw new LanguageModelFailed(`the answer of the events is refused: ${refusal}`)
    }
    if (corrections.length > 0) {
      this.log.warn(
        { newItems: byRef.size, storedItems: storedByRef.size, ...summaryOfCorrections(corrections) },
        'the answer of the events was corrected'
      )
    }
    return events
      .filter((event) => event.storedRef === null)
      .map((event) => storyItemOf(event.members))
      .sort((a, b) => selected.indexOf(a) - selected.indexOf(b))
  }
}
