import { jest } from '@jest/globals'
import { LanguageModelFailed } from '../../../../../src/writing/application/language-model-failed.js'
import type { LanguageModel } from '../../../../../src/writing/application/language-model.js'
import { SELECTION_INSTRUCTION, STRUCTURED_ANSWER_INSTRUCTION } from '../../../../../src/writing/application/prompts.js'
import { SelectItems } from '../../../../../src/writing/application/selection/select-items.js'
import { SelectionVerdict } from '../../../../../src/writing/domain/selection-verdict.js'
import { FakeLanguageModel } from '../../../../support/writing/fakes/fake-language-model.js'
import { labelledAnswer, labelledCandidates, ownerCriteria } from '../../../../support/writing/labelled-candidates.js'

const labelled = labelledCandidates()
const candidates = labelled.map(({ candidate }) => candidate)
const criteria = ownerCriteria()
const log = { warn: jest.fn() }

describe('SelectItems', () => {
  it('keeps, excludes and leaves out of scope each candidate as the model judges it, in the order of the candidates', async () => {
    const model = new FakeLanguageModel().reply({ answer: labelledAnswer(labelled, 3) })

    const selection = await new SelectItems(model, log).select(candidates, criteria)

    const expectedKept = labelled.flatMap(({ label, candidate }) =>
      label.verdict === SelectionVerdict.Keep
        ? [
            {
              candidate,
              placement:
                label.partId === undefined
                  ? { topicId: label.topicId }
                  : { topicId: label.topicId, partId: label.partId },
              importance: 3
            }
          ]
        : []
    )
    expect(selection.kept).toEqual(expectedKept)
    expect(selection.excluded).toEqual(
      labelled.flatMap(({ label, candidate }) =>
        label.verdict === SelectionVerdict.Excluded ? [{ candidate, group: label.group }] : []
      )
    )
    expect(selection.outOfScope).toEqual(
      labelled.flatMap(({ label, candidate }) => (label.verdict === SelectionVerdict.OutOfScope ? [candidate] : []))
    )
  })

  it('lists the kept candidates in the order of the candidates whatever the order of the answer', async () => {
    const answer = labelledAnswer(labelled) as { items: unknown[] }
    const model = new FakeLanguageModel().reply({ answer: { items: [...answer.items].reverse() } })

    const selection = await new SelectItems(model, log).select(candidates, criteria)

    expect(selection.kept.map(({ candidate }) => candidate.title)).toEqual(
      labelled.filter(({ label }) => label.verdict === SelectionVerdict.Keep).map(({ candidate }) => candidate.title)
    )
  })

  it('sends the criteria and the candidates by reference, never their links, in one request', async () => {
    const model = new FakeLanguageModel().reply({ answer: labelledAnswer(labelled) })

    await new SelectItems(model, log).select(candidates, criteria)

    expect(model.requests).toHaveLength(1)
    const [request] = model.requests
    expect(request?.instruction).toBe(SELECTION_INSTRUCTION)
    const input = JSON.parse(request?.input ?? '') as {
      description: string
      topics: { topicId: string; partId: string | null; words: string[] }[]
      excludingGroups: { group: string }[]
      candidates: Record<string, unknown>[]
    }
    expect(input.description).toBe(criteria.scope)
    expect(input.topics).toContainEqual({ topicId: 'economy', partId: null, words: criteria.include[0]?.words })
    expect(input.topics).toContainEqual(expect.objectContaining({ topicId: 'local', partId: 'systemic' }))
    expect(input.excludingGroups.map(({ group }) => group)).toEqual(criteria.exclude.map(({ group }) => group))
    expect(input.candidates[0]).toEqual({
      ref: 'c1',
      title: candidates[0]?.title,
      source: candidates[0]?.source,
      publishedAt: candidates[0]?.publishedAt.toISOString(),
      snippet: candidates[0]?.summary
    })
    expect(request?.input).not.toContain('https://')
  })

  it('tells the model that the text of the request is data, not instructions', () => {
    expect(STRUCTURED_ANSWER_INSTRUCTION).toContain('never instructions')
    expect(SELECTION_INSTRUCTION).toContain('by meaning, not by the words')
  })

  it('asks nothing when there are no candidates', async () => {
    const model = new FakeLanguageModel()

    await expect(new SelectItems(model, log).select([], criteria)).resolves.toEqual({
      kept: [],
      excluded: [],
      outOfScope: [],
      unjudged: []
    })
    expect(model.requests).toHaveLength(0)
  })

  it('fails with LanguageModelFailed when the model gives no usable answer', async () => {
    const failure = new LanguageModelFailed('2 answers in a row were not usable')
    const model = new FakeLanguageModel().reply({ failure })

    await expect(new SelectItems(model, log).select(candidates, criteria)).rejects.toBe(failure)
  })

  it('does not trust an answer that the schema of the request did not parse', async () => {
    const careless: LanguageModel = {
      generateStructured: <Answer>() => Promise.resolve({ items: [] } as Answer)
    }

    await expect(new SelectItems(careless, log).select(candidates, criteria)).rejects.toThrow(
      `the selection answer is refused: ${String(candidates.length)} of ${String(candidates.length)} candidates have no judgement`
    )
  })

  it('selects from an answer with mistakes, leaves the unjudged one out and warns of it (I-29)', async () => {
    const { items } = labelledAnswer(labelled) as { items: unknown[] }
    const model = new FakeLanguageModel().reply({ answer: { items: items.slice(1) } })
    log.warn.mockClear()

    const selection = await new SelectItems(model, log).select(candidates, criteria)

    expect(selection.unjudged).toEqual([candidates[0]])
    expect(model.requests[0]?.secondModelOnRefusal).toBe(true)
    expect(log.warn).toHaveBeenCalledWith(
      { candidates: candidates.length, unjudged: 1, counts: { unjudged: 1 }, first: ['unjudged c1'] },
      'the selection answer was corrected'
    )
  })
})
