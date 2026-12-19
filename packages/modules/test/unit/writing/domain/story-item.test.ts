import { storyItemOf } from '../../../../src/writing/domain/story-item.js'
import { aSelected } from '../../../support/writing/builders/selected-candidate.js'

describe('storyItemOf', () => {
  it('picks the most important candidate of an event', () => {
    const event = [aSelected('a', 2), aSelected('b', 5), aSelected('c', 4)] as const

    expect(storyItemOf(event)).toBe(event[1])
  })

  it('picks the earliest published of equally important candidates', () => {
    const late = aSelected('late', 4, { publishedAt: new Date('2026-12-01T12:00:00Z') })
    const early = aSelected('early', 4, { publishedAt: new Date('2026-12-01T08:00:00Z') })
    const same = aSelected('same', 4, { publishedAt: new Date('2026-12-01T08:00:00Z') })

    expect(storyItemOf([late, early, same])).toBe(early)
  })

  it('takes the one candidate of an event reported once', () => {
    const only = aSelected('only')

    expect(storyItemOf([only])).toBe(only)
  })
})
