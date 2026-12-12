import {
  readWriting,
  SUMMARY_LENGTH,
  type WritingAnswerItem,
  writingAnswerSchema
} from '../../../../../src/writing/application/writing/writing-answer.js'
import { HighlightKind } from '../../../../../src/writing/domain/post-writing.js'

const titles = new Map([
  ['i1', { id: 'rate', title: 'Долар — 45,21 грн' }],
  ['i2', { id: 'trains', title: 'Поїзд скасовано з 3 грудня' }]
])
const item = (ref: string, emoji: string | null, numbers: string[] = [], dates: string[] = []): WritingAnswerItem => ({
  ref,
  emoji,
  numbers,
  dates
})

describe('writingAnswerSchema', () => {
  it('takes a null summary, and a reference the request does not have, which costs only that item (I-29)', () => {
    const schema = writingAnswerSchema()
    expect(schema.safeParse({ items: [item('i1', null)], summary: null }).success).toBe(true)
    expect(schema.safeParse({ items: [item('i9', null)], summary: null }).success).toBe(true)
  })
})

describe('readWriting', () => {
  it("gives each item's emoji and the highlights its title holds, by the item's id, and the summary", () => {
    const writing = readWriting(
      {
        items: [item('i1', ' 💵 ', ['45,21', '99']), item('i2', '🚆', [], ['з 3 грудня'])],
        summary: { text: ' Долар — 45,21 грн. ', numbers: ['45,21'], dates: ['завтра'] }
      },
      titles,
      true
    )

    expect(writing).toEqual({
      items: new Map([
        ['rate', { emoji: '💵', highlights: [{ kind: HighlightKind.Number, text: '45,21' }] }],
        ['trains', { emoji: '🚆', highlights: [{ kind: HighlightKind.Date, text: 'з 3 грудня' }] }]
      ]),
      summary: { text: 'Долар — 45,21 грн.', highlights: [{ kind: HighlightKind.Number, text: '45,21' }] }
    })
  })

  it('leaves out an emoji that is not one emoji, a second answer for an item, and a blank highlight', () => {
    const writing = readWriting(
      { items: [item('i1', 'долар', [' ']), item('i1', '💵'), item('i2', null)], summary: null },
      titles,
      true
    )

    expect(writing).toEqual({
      items: new Map([
        ['rate', { highlights: [] }],
        ['trains', { highlights: [] }]
      ])
    })
  })

  it('keeps at most three highlights, a number and a date in turn', () => {
    const highlightsOf = (numbers: string[], dates: string[]): string[] =>
      readWriting({ items: [item('i1', null, numbers, dates)], summary: null }, titles, false)
        .items.get('rate')
        ?.highlights.map((highlight) => `${highlight.kind}:${highlight.text}`) ?? []

    expect(highlightsOf(['45', '45,21', '21'], ['Долар'])).toEqual(['number:45', 'date:Долар', 'number:45,21'])
    expect(highlightsOf(['45', '45,21', '21', '4'], [])).toEqual(['number:45', 'number:45,21', 'number:21'])
  })

  it(`leaves out a summary that is empty, over ${String(SUMMARY_LENGTH)} characters, or not asked for`, () => {
    const summaryOf = (text: string, withSummary = true): unknown =>
      readWriting({ items: [], summary: { text, numbers: [], dates: [] } }, titles, withSummary).summary

    expect(summaryOf('  ')).toBeUndefined()
    expect(summaryOf('а'.repeat(SUMMARY_LENGTH + 1))).toBeUndefined()
    expect(summaryOf('Підсумок', false)).toBeUndefined()
    expect(summaryOf('а'.repeat(SUMMARY_LENGTH))).toBeDefined()
  })
})
