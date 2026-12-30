import {
  DEFAULT_LIMITS,
  drawPause,
  GOOGLE_NEWS_SOURCE,
  isUnlimited,
  NO_LIMIT,
  retryAfterOf
} from '../../../../src/search/domain/outside-limit.js'

describe('the pause between two requests of a source', () => {
  it('is drawn within its range, never under its start nor over its end', () => {
    const range = { fromMs: 2000, toMs: 3000 }

    expect(drawPause(range, () => 0)).toBe(2000)
    expect(drawPause(range, () => 0.9999999)).toBe(3000)
    expect(drawPause(range, () => 0.5)).toBe(2500)
    // A chance that strays outside [0, 1) still stays in the range
    expect(drawPause(range, () => 1)).toBe(3000)
    expect(drawPause(range, () => -1)).toBe(2000)
  })

  it('draws every whole millisecond of the range with the same chance, and nothing else', () => {
    const range = { fromMs: 10, toMs: 14 }
    const drawn = new Set<number>()
    for (let step = 0; step < 1000; step += 1) drawn.add(drawPause(range, () => step / 1000))

    expect([...drawn].sort()).toEqual([10, 11, 12, 13, 14])
  })

  it('is the same number when both ends are, and none when there is no range or it is 0 to 0', () => {
    expect(drawPause({ fromMs: 2000, toMs: 2000 }, () => 0.7)).toBe(2000)
    expect(drawPause(null, () => 0.7)).toBe(0)
    expect(drawPause({ fromMs: 0, toMs: 0 }, () => 0.7)).toBe(0)
  })
})

describe('the limit of a source', () => {
  it('is off when every part is: no pause, a pause of 0 to 0, and no number of requests', () => {
    expect(isUnlimited(NO_LIMIT)).toBe(true)
    expect(isUnlimited({ ...NO_LIMIT, pause: { fromMs: 0, toMs: 0 } })).toBe(true)
  })

  it.each([
    ['a pause', { ...NO_LIMIT, pause: { fromMs: 0, toMs: 1 } }],
    ['a number in a minute', { ...NO_LIMIT, perMinute: 30 }],
    ['a number in an hour', { ...NO_LIMIT, perHour: 500 }],
    ['a number at once', { ...NO_LIMIT, atOnce: 2 }]
  ])('is on with %s alone', (_part, limit) => {
    expect(isUnlimited(limit)).toBe(false)
  })

  it('has by default no limit but a pause of 2 to 3 seconds for Google News and for Bing News', () => {
    const pause = { ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } }
    expect(DEFAULT_LIMITS).toEqual({ [GOOGLE_NEWS_SOURCE]: pause, 'bing-news': pause })
  })
})

describe('the wait that a site names', () => {
  const now = new Date('2026-12-30T10:00:00Z')

  it.each([
    ['seconds', '120', 120_000],
    ['no wait', '0', 0],
    ['a date', 'Wed, 30 Dec 2026 10:01:30 GMT', 90_000],
    ['seconds with spaces', ' 7 ', 7000]
  ])('is read from %s', (_form, header, wait) => {
    expect(retryAfterOf(header, now)).toBe(wait)
  })

  it.each([
    ['nothing', undefined],
    ['an empty text', ''],
    ['a text that is neither', 'soon'],
    ['a date in the past', 'Wed, 30 Dec 2026 09:00:00 GMT']
  ])('is nothing for %s', (_form, header) => {
    expect(retryAfterOf(header, now)).toBeUndefined()
  })
})
