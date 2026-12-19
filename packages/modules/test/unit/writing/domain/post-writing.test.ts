import { HIGHLIGHT_LIMIT, HighlightKind, isEmoji, segmentsOf } from '../../../../src/writing/domain/post-writing.js'

describe('isEmoji', () => {
  it.each(['💵', '🚆', '🕯', '⚠️', '🇪🇺', '👍🏽', '👨‍👩‍👧', '🏳️‍🌈', '▪️'])('takes %s', (emoji) => {
    expect(isEmoji(emoji)).toBe(true)
  })

  it.each(['', 'a', '1', '💵💵', '💵 ', 'НБУ', '<b>', '🇪', '1️⃣'])('refuses %j', (text) => {
    expect(isEmoji(text)).toBe(false)
  })
})

describe('segmentsOf', () => {
  const number = (text: string): { kind: HighlightKind; text: string } => ({ kind: HighlightKind.Number, text })
  const date = (text: string): { kind: HighlightKind; text: string } => ({ kind: HighlightKind.Date, text })

  it('cuts the text at its highlights, in the order of the text', () => {
    expect(segmentsOf({ text: 'До 31 грудня — 45,21 грн', highlights: [number('45,21'), date('31 грудня')] })).toEqual([
      { text: 'До ' },
      { text: '31 грудня', kind: HighlightKind.Date },
      { text: ' — ' },
      { text: '45,21', kind: HighlightKind.Number },
      { text: ' грн' }
    ])
  })

  it('marks the next free occurrence of a repeated highlight, and leaves out one that is not found, overlaps or is empty', () => {
    expect(
      segmentsOf({
        text: '3 черги і 3 години',
        highlights: [number('3'), number('3'), number('черги і 3'), number('5'), number(' ')]
      })
    ).toEqual([
      { text: '3', kind: HighlightKind.Number },
      { text: ' черги і ' },
      { text: '3', kind: HighlightKind.Number },
      { text: ' години' }
    ])
  })

  it(`marks at most ${String(HIGHLIGHT_LIMIT)} highlights`, () => {
    const segments = segmentsOf({ text: '1 2 3 4', highlights: ['1', '2', '3', '4'].map(number) })

    expect(segments.filter((segment) => segment.kind !== undefined)).toHaveLength(HIGHLIGHT_LIMIT)
    expect(segments.map((segment) => segment.text).join('')).toBe('1 2 3 4')
  })

  it('gives a text without highlights as one piece, and an empty text as none', () => {
    expect(segmentsOf({ text: 'Новини', highlights: [] })).toEqual([{ text: 'Новини' }])
    expect(segmentsOf({ text: '', highlights: [] })).toEqual([])
  })
})
