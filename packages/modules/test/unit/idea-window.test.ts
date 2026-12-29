import { windowOf } from '../../src/bot-ideas/application/idea-window.js'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const first = new Date('2026-12-29T10:00:00Z')
const after = (hours: number): Date => new Date(first.getTime() + hours * HOUR)
const made = (createdAt: Date, windowStart: Date | null = first): { createdAt: Date; windowStart: Date | null } => ({
  createdAt,
  windowStart
})

describe('the window of 24 hours of the requests of a user', () => {
  it('is none before a first request', () => {
    expect(windowOf([], first)).toEqual({ used: 0, startedAt: null, endsAt: null })
  })

  it('begins with the first request and ends 24 hours later, whatever the others were made', () => {
    const ideas = [made(first), made(after(2)), made(after(9))]
    expect(windowOf(ideas, after(10))).toEqual({ used: 3, startedAt: first, endsAt: new Date(first.getTime() + DAY) })
  })

  it('still holds a request made one millisecond before its end', () => {
    const justBefore = new Date(first.getTime() + DAY - 1)
    expect(windowOf([made(first), made(after(5))], justBefore)).toMatchObject({ used: 2 })
  })

  it('gives all of them back at its end, the later ones too, which a rolling count would keep', () => {
    const ideas = [made(first), made(after(5)), made(after(23))]
    expect(windowOf(ideas, new Date(first.getTime() + DAY))).toEqual({ used: 0, startedAt: null, endsAt: null })
    expect(windowOf(ideas, after(30))).toEqual({ used: 0, startedAt: null, endsAt: null })
  })

  it('begins the next window with the next request', () => {
    const next = after(26)
    const ideas = [made(first), made(after(5)), made(next, next)]
    expect(windowOf(ideas, after(27))).toEqual({ used: 1, startedAt: next, endsAt: new Date(next.getTime() + DAY) })
  })

  it('counts a request of the release before, which names no window, as its own, by when it was made', () => {
    const ideas = [made(after(1), null), made(after(4), null)]
    expect(windowOf(ideas, after(5))).toEqual({ used: 2, startedAt: after(1), endsAt: after(25) })
    expect(windowOf(ideas, after(25))).toEqual({ used: 1, startedAt: after(4), endsAt: after(28) })
  })
})
