import { z } from 'zod'

import {
  correctionOf,
  refusalOf,
  summaryOfCorrections
} from '../../../../src/writing/application/answer-corrections.js'
import { languageCheckAnswerSchema } from '../../../../src/writing/application/language/language-check-answer.js'
import { writingAnswerSchema } from '../../../../src/writing/application/writing/writing-answer.js'

const unknown = (ref: string): ReturnType<typeof correctionOf> => correctionOf('unknownRef', ref)

describe('summaryOfCorrections', () => {
  it('counts each kind and names the first five', () => {
    const corrections = [...['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].map(unknown), correctionOf('unplaced', 'n7')]

    expect(summaryOfCorrections(corrections)).toEqual({
      counts: { unknownRef: 6, unplaced: 1 },
      first: ['unknownRef n1', 'unknownRef n2', 'unknownRef n3', 'unknownRef n4', 'unknownRef n5']
    })
  })

  it('cuts a reference the model wrote, so that no log or error holds a long text of it', () => {
    expect(unknown('x'.repeat(500)).ref).toBe('x'.repeat(20))
  })
})

describe('refusalOf', () => {
  it('allows up to a fifth of the items with nothing said of them', () => {
    expect(refusalOf('items are missing', 2, 10, [])).toBeUndefined()
    expect(refusalOf('items are missing', 0, 0, [])).toBeUndefined()
  })

  it('refuses more than a fifth, saying how many and what was corrected', () => {
    expect(refusalOf('items are missing', 3, 10, [unknown('n9'), correctionOf('unplaced', 'n3')])).toBe(
      '3 of 10 items are missing (unknownRef 1, unplaced 1; first: unknownRef n9, unplaced n3)'
    )
  })
})

describe('the JSON schemas sent to the model (I-14)', () => {
  const refs = Array.from({ length: 400 }, (_none, index) => `t${String(index + 1)}`)
  const never = (): boolean => false

  it('does not grow with the texts of the language check', () => {
    const schemaOf = (names: readonly string[]): unknown =>
      z.toJSONSchema(languageCheckAnswerSchema(new Map(names.map((ref) => [ref, ref])), never))

    expect(schemaOf(refs)).toEqual(schemaOf(['t1']))
  })

  it('does not list the references of the writing', () => {
    expect(JSON.stringify(z.toJSONSchema(writingAnswerSchema()))).not.toContain('"enum"')
  })
})
