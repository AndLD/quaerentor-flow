import { z } from 'zod'

import {
  readSelectionAnswer,
  type SelectionAnswerItem,
  selectionAnswerSchema
} from '../../../../../src/writing/application/selection/selection-answer.js'
import type { SearchCriteria } from '../../../../../src/writing/domain/search-criteria.js'
import { SelectionVerdict } from '../../../../../src/writing/domain/selection-verdict.js'

const criteria: SearchCriteria = {
  scope: 'Україна',
  include: [
    { topicId: 'economy', words: ['НБУ'], queries: ['запит'] },
    { topicId: 'local', partId: 'cities', words: ['Київрада'], queries: ['запит'] },
    { topicId: 'local', partId: 'systemic', words: ['вартість проїзду'], queries: ['запит'] }
  ],
  exclude: [{ group: 'Обстріли та тривоги', words: ['обстріл'] }]
}
const candidates = new Map([
  ['c1', 'first'],
  ['c2', 'second'],
  ['c3', 'third']
])

const keep = (ref: string, changes: Partial<SelectionAnswerItem> = {}): SelectionAnswerItem => ({
  ref,
  verdict: SelectionVerdict.Keep,
  topicId: 'economy',
  partId: null,
  importance: 4,
  excludedGroup: null,
  ...changes
})
const excluded = (ref: string, group: string | null = 'Обстріли та тривоги'): SelectionAnswerItem => ({
  ref,
  verdict: SelectionVerdict.Excluded,
  topicId: null,
  partId: null,
  importance: null,
  excludedGroup: group
})
const outOfScope = (ref: string): SelectionAnswerItem => ({
  ref,
  verdict: SelectionVerdict.OutOfScope,
  topicId: null,
  partId: null,
  importance: null,
  excludedGroup: null
})

describe('readSelectionAnswer', () => {
  it('reads a judgement of every candidate, with the placement of a kept one in the shape of the criteria', () => {
    const answer = {
      items: [keep('c1'), excluded('c2'), keep('c3', { topicId: 'local', partId: 'systemic', importance: 5 })]
    }

    expect(readSelectionAnswer(answer, candidates, criteria)).toEqual({
      judgements: [
        { verdict: SelectionVerdict.Keep, candidate: 'first', placement: { topicId: 'economy' }, importance: 4 },
        { verdict: SelectionVerdict.Excluded, candidate: 'second', group: 'Обстріли та тривоги' },
        {
          verdict: SelectionVerdict.Keep,
          candidate: 'third',
          placement: { topicId: 'local', partId: 'systemic' },
          importance: 5
        }
      ],
      unjudged: [],
      corrections: []
    })
  })

  it('reads a candidate out of scope', () => {
    const answer = { items: [outOfScope('c1'), outOfScope('c2'), outOfScope('c3')] }

    expect(readSelectionAnswer(answer, candidates, criteria).judgements).toContainEqual({
      verdict: SelectionVerdict.OutOfScope,
      candidate: 'second'
    })
  })
})

/** Ten candidates, so that two of them with no judgement are a fifth. */
const ten = new Map(Array.from({ length: 10 }, (_none, index) => [`c${String(index + 1)}`, index + 1]))
const judged = (...left: number[]): SelectionAnswerItem[] =>
  [...ten].filter(([, number]) => !left.includes(number)).map(([ref]) => outOfScope(ref))

describe('readSelectionAnswer, an answer with mistakes (I-29)', () => {
  it('leaves out a judgement of a reference that names no candidate', () => {
    const read = readSelectionAnswer({ items: [...judged(), keep('c99')] }, ten, criteria)

    expect(read.judgements).toHaveLength(10)
    expect(read.corrections).toEqual([{ kind: 'unknownRef', ref: 'c99' }])
  })

  it('counts the first judgement of a candidate judged twice', () => {
    const read = readSelectionAnswer({ items: [...judged(), keep('c2')] }, ten, criteria)

    expect(read.judgements).toContainEqual({ verdict: SelectionVerdict.OutOfScope, candidate: 2 })
    expect(read.judgements).toHaveLength(10)
    expect(read.corrections).toEqual([{ kind: 'repeatedRef', ref: 'c2' }])
  })

  it('leaves a candidate the answer does not judge without a judgement', () => {
    const read = readSelectionAnswer({ items: judged(9, 10) }, ten, criteria)

    expect(read.unjudged).toEqual([9, 10])
    expect(read.refusal).toBeUndefined()
  })

  it.each([
    ['a kept candidate with a topic not in the criteria', keep('c1', { topicId: 'weather' })],
    ['a kept candidate with no part of a topic shown in parts', keep('c1', { topicId: 'local' })],
    ['a kept candidate with a part of a topic with no parts', keep('c1', { partId: 'cities' })],
    ['a kept candidate with no importance', keep('c1', { importance: null })],
    ['an excluded candidate with no group', excluded('c1', null)],
    ['an excluded candidate with a group not in the criteria', excluded('c1', 'Погода')]
  ])('treats %s as one with no judgement', (_case, item) => {
    const read = readSelectionAnswer({ items: [item, ...judged(1)] }, ten, criteria)

    expect(read.unjudged).toEqual([1])
    expect(read.judgements).toHaveLength(9)
    expect(read.corrections).toEqual([{ kind: 'invalidJudgement', ref: 'c1' }])
  })

  it('refuses an answer that leaves more than a fifth of the candidates without a judgement', () => {
    const items = [...judged(1, 9, 10), keep('c1', { importance: null })]

    expect(readSelectionAnswer({ items }, ten, criteria).refusal).toBe(
      '3 of 10 candidates have no judgement (invalidJudgement 1, unjudged 2; first: invalidJudgement c1, unjudged c9, unjudged c10)'
    )
  })
})

describe('selectionAnswerSchema', () => {
  const schema = selectionAnswerSchema(candidates, criteria)

  it('parses a usable answer', () => {
    const answer = { items: [keep('c1'), excluded('c2'), outOfScope('c3')] }

    expect(schema.parse(answer)).toEqual(answer)
  })

  it('does not parse an answer with too much missing, so the model is asked again', () => {
    const result = schema.safeParse({ items: [keep('c1'), keep('c1'), keep('c3')] })

    expect(result.success).toBe(false)
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      expect.stringContaining('1 of 3 candidates have no judgement') as string
    ])
  })

  it('does not parse an importance off the scale', () => {
    expect(schema.safeParse({ items: [keep('c1', { importance: 6 }), keep('c2'), keep('c3')] }).success).toBe(false)
  })

  it('tells the model the verdicts, the topics, the parts and the groups of the request', () => {
    const json = JSON.stringify(z.toJSONSchema(schema))

    for (const value of ['out_of_scope', 'economy', 'local', 'systemic', 'Обстріли та тривоги']) {
      expect(json).toContain(`"${value}"`)
    }
  })

  it('sends a JSON schema that does not grow with the candidates (I-14)', () => {
    const many = new Map(Array.from({ length: 400 }, (_none, index) => [`c${String(index + 1)}`, 'one']))

    expect(z.toJSONSchema(selectionAnswerSchema(many, criteria))).toEqual(z.toJSONSchema(schema))
  })

  it('allows only null for the parts and the groups when the criteria have none', () => {
    const plain = selectionAnswerSchema(new Map([['c1', 'first']]), {
      ...criteria,
      include: [{ topicId: 'economy', words: ['НБУ'], queries: ['запит'] }],
      exclude: []
    })

    expect(plain.safeParse({ items: [keep('c1')] }).success).toBe(true)
    expect(plain.safeParse({ items: [keep('c1', { partId: 'cities' })] }).success).toBe(false)
    expect(plain.safeParse({ items: [excluded('c1')] }).success).toBe(false)
  })
})
