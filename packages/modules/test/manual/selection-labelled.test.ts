import { LEGACY_JUDGEMENT } from '../../src/migration/application/legacy-configuration.js'
import { SelectItems, type Selection } from '../../src/writing/application/selection/select-items.js'
import { SelectionVerdict } from '../../src/writing/domain/selection-verdict.js'
import { GeminiLanguageModel } from '../../src/writing/infrastructure/gemini/gemini-language-model.js'
import { labelledCandidates, ownerCriteria, type SelectionLabel } from '../support/writing/labelled-candidates.js'

// The labelled candidates against the real model (task 3.4, I-86), with the owner's bot as its migration from 0.1.0 writes it. GEMINI_API_KEY
// (from .env.manual at the root) runs it; GEMINI_MODEL picks the model to compare.
const apiKey = process.env['GEMINI_API_KEY'] ?? ''
const model = process.env['GEMINI_MODEL'] ?? 'gemini-flash-lite-latest'
const apiUrl = 'https://generativelanguage.googleapis.com'
const labelled = labelledCandidates()

/** The verdict the selection gave a candidate, in the shape of a label. */
function verdictOf(selection: Selection, link: string): SelectionLabel | undefined {
  const kept = selection.kept.find(({ candidate }) => candidate.link === link)
  if (kept !== undefined) {
    const { topicId, partId } = kept.placement
    return partId === undefined
      ? { verdict: SelectionVerdict.Keep, topicId }
      : { verdict: SelectionVerdict.Keep, topicId, partId }
  }
  const excluded = selection.excluded.find(({ candidate }) => candidate.link === link)
  if (excluded !== undefined) return { verdict: SelectionVerdict.Excluded, group: excluded.group }
  return selection.outOfScope.some((candidate) => candidate.link === link)
    ? { verdict: SelectionVerdict.OutOfScope }
    : undefined
}

// A run without the key skips the suite instead of failing
const describeWithKey = apiKey === '' ? describe.skip : describe

describeWithKey(`the labelled candidates against ${model}`, () => {
  let selection: Selection

  beforeAll(async () => {
    const criteria = ownerCriteria()
    selection = await new SelectItems(new GeminiLanguageModel({ apiKey, apiUrl, model }), {
      warn: () => undefined
    }).select(
      labelled.map(({ candidate }) => candidate),
      { ...criteria, scope: `${criteria.scope}\n\n${LEGACY_JUDGEMENT}` }
    )
  })

  it.each(labelled.map(({ label, candidate }) => [candidate.title, label, candidate.link] as const))(
    '%s',
    (_title, label, link) => {
      expect(verdictOf(selection, link)).toEqual(label)
    }
  )
})
