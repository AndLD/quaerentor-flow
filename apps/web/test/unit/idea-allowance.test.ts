import { UNLIMITED, type IdeaAllowance } from '@quaerentor/contracts'
import { allowanceNoteOf, botsLeftOf, mayAsk, resetWordsOf } from '../../src/lib/bots/idea-allowance'

const allowance = (rest: Partial<IdeaAllowance> = {}): IdeaAllowance => ({
  most: 10,
  left: 3,
  resetsAt: '2026-12-29T15:20:00.000Z',
  serviceUsedUp: false,
  readAt: '2026-12-29T10:00:00.000Z',
  ...rest
})

describe('the bots a user may still make', () => {
  it('is the limit less the bots they have, never below none, and no end where the plan has no limit', () => {
    expect(botsLeftOf(5, 2)).toBe(3)
    expect(botsLeftOf(1, 4)).toBe(0)
    expect(botsLeftOf(UNLIMITED, 400)).toBe(Number.POSITIVE_INFINITY)
  })
})

describe('when the line of the suggestions left stands (I-237)', () => {
  it.each([
    ['more bots left than suggestions', 4, 'line'],
    ['as many bots left as suggestions: the bots end with them', 3, 'hidden'],
    ['fewer bots left than suggestions: the bots end first', 2, 'hidden'],
    ['no limit of bots', Number.POSITIVE_INFINITY, 'line']
  ])('with %s', (_name, botsLeft, kind) => {
    expect(allowanceNoteOf(allowance(), botsLeft).kind).toBe(kind)
  })

  it('is the first window, with none yet made, as the line of all of them', () => {
    expect(allowanceNoteOf(allowance({ left: 10, resetsAt: null }), 11).kind).toBe('line')
    expect(allowanceNoteOf(allowance({ left: 10, resetsAt: null }), 10).kind).toBe('hidden')
  })

  it('says that none are left, with the way to a bot by hand where a bot may be made', () => {
    expect(allowanceNoteOf(allowance({ left: 0 }), 5)).toEqual({ kind: 'none', byHand: true })
    expect(allowanceNoteOf(allowance({ left: 0 }), Number.POSITIVE_INFINITY)).toEqual({ kind: 'none', byHand: true })
    expect(allowanceNoteOf(allowance({ left: 0 }), 0)).toEqual({ kind: 'none', byHand: false })
  })

  it("says that the service's own are used up, whatever the bots left", () => {
    expect(allowanceNoteOf(allowance({ serviceUsedUp: true }), 1)).toEqual({ kind: 'service', byHand: true })
    expect(allowanceNoteOf(allowance({ serviceUsedUp: true }), 0)).toEqual({ kind: 'service', byHand: false })
  })

  it("puts the user's own none left before the service's", () => {
    expect(allowanceNoteOf(allowance({ left: 0, serviceUsedUp: true }), 4).kind).toBe('none')
  })

  it('lets a request be made only where it is not refused beforehand', () => {
    expect(mayAsk({ kind: 'hidden' })).toBe(true)
    expect(mayAsk({ kind: 'line' })).toBe(true)
    expect(mayAsk({ kind: 'none', byHand: true })).toBe(false)
    expect(mayAsk({ kind: 'service', byHand: false })).toBe(false)
  })
})

describe('the words of the moment when all are back', () => {
  const now = new Date('2026-12-29T10:00:00Z').getTime()

  it('names the time in the time zone of the user, with its offset, and the hours to it', () => {
    expect(resetWordsOf('2026-12-29T15:20:00Z', now, 'Europe/Kyiv', 'en')).toEqual({
      day: 'today',
      time: '17:20 GMT+2',
      hours: 5,
      minutes: 20
    })
    expect(resetWordsOf('2026-12-29T15:20:00Z', now, 'America/New_York', 'en')).toMatchObject({
      time: '10:20 GMT-5',
      day: 'today'
    })
  })

  it('says tomorrow where the reset falls on the next day of the user, not of the service', () => {
    // 22:00 on the 29th in Kyiv, and the reset is 03:10 on the 30th there
    const late = new Date('2026-12-29T20:00:00Z').getTime()
    expect(resetWordsOf('2026-12-30T01:10:00Z', late, 'Europe/Kyiv', 'en')).toMatchObject({
      day: 'tomorrow',
      hours: 5,
      minutes: 10
    })
    // The same moments in Los Angeles are both on the 29th
    expect(resetWordsOf('2026-12-30T01:10:00Z', late, 'America/Los_Angeles', 'en')).toMatchObject({ day: 'today' })
  })

  it('rounds the time to the reset up to the minute, and is none at its end', () => {
    expect(resetWordsOf('2026-12-29T10:00:30Z', now, 'Europe/Kyiv', 'en')).toMatchObject({ hours: 0, minutes: 1 })
    expect(resetWordsOf('2026-12-29T10:00:00Z', now, 'Europe/Kyiv', 'en')).toMatchObject({ hours: 0, minutes: 0 })
    expect(resetWordsOf('2026-12-29T09:00:00Z', now, 'Europe/Kyiv', 'en')).toMatchObject({ hours: 0, minutes: 0 })
  })

  it('writes the time of day as the reader of the language does', () => {
    expect(resetWordsOf('2026-12-29T15:20:00Z', now, 'Europe/Kyiv', 'de').time).toBe('17:20 GMT+2')
  })
})
