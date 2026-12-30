import {
  NO_COUNTS_SHOWN,
  OUTSIDE_LIMIT_BOUNDS,
  OUTSIDE_LIMIT_PROBLEM,
  outsideCountsSchema,
  outsideLimitProblem,
  outsideLimitSchema,
  outsideSourceIdSchema
} from '../../src/index.js'

const limit = { pause: { fromMs: 1000, toMs: 2000 }, perMinute: 30, perHour: null, atOnce: 2, tries: 3 }

describe('the limit of an outside source (task 28.5)', () => {
  it('takes a limit with every part, a fixed pause, a pause of exactly 60 seconds and one with every part empty', () => {
    expect(outsideLimitSchema.safeParse(limit).success).toBe(true)
    expect(outsideLimitSchema.safeParse({ ...limit, pause: { fromMs: 500, toMs: 500 } }).success).toBe(true)
    expect(outsideLimitSchema.safeParse({ ...limit, pause: { fromMs: 0, toMs: 60_000 } }).success).toBe(true)
    expect(
      outsideLimitSchema.safeParse({ pause: null, perMinute: null, perHour: null, atOnce: null, tries: 1 }).success
    ).toBe(true)
  })

  it('names the reason that a pause is refused, which the page and the route share', () => {
    expect(outsideLimitProblem({ pause: null })).toBeNull()
    expect(outsideLimitProblem({ pause: { fromMs: 1, toMs: 1 } })).toBeNull()
    expect(outsideLimitProblem({ pause: { fromMs: 3000, toMs: 2000 } })).toBe(OUTSIDE_LIMIT_PROBLEM.PauseOrder)
    expect(outsideLimitProblem({ pause: { fromMs: 0, toMs: OUTSIDE_LIMIT_BOUNDS.longestPauseMs + 1 } })).toBe(
      OUTSIDE_LIMIT_PROBLEM.PauseLong
    )
  })

  it('refuses a pause that is out of order or too long with its reason as the message, and every number out of its bounds', () => {
    const order = outsideLimitSchema.safeParse({ ...limit, pause: { fromMs: 3000, toMs: 2000 } })
    expect(order.error?.issues).toMatchObject([{ path: ['pause'], message: 'pause-order' }])
    const long = outsideLimitSchema.safeParse({ ...limit, pause: { fromMs: 0, toMs: 61_000 } })
    expect(long.error?.issues).toMatchObject([{ path: ['pause'], message: 'pause-long' }])
    for (const bad of [
      { tries: 0 },
      { tries: 6 },
      { perMinute: 0 },
      { perMinute: OUTSIDE_LIMIT_BOUNDS.mostPerMinute + 1 },
      { perHour: 1.5 },
      { atOnce: -1 },
      { pause: { fromMs: -1, toMs: 5 } },
      { extra: 1 }
    ]) {
      expect(outsideLimitSchema.safeParse({ ...limit, ...bad }).success).toBe(false)
    }
  })

  it('names a source in a path by a name or a host alone, never an address, a path, a port or a user', () => {
    for (const good of ['google-news', 'feeds.example.com', 'tavily', 'xn--e1afmkfd.example']) {
      expect(outsideSourceIdSchema.safeParse(good).success).toBe(true)
    }
    for (const bad of [
      '',
      'https://feeds.example.com/rss?x=1',
      'a/b',
      'a.example:8080',
      'u@a.example',
      'a b',
      'x'.repeat(254)
    ]) {
      expect(outsideSourceIdSchema.safeParse(bad).success).toBe(false)
    }
  })

  it('has no count for a source that was not asked', () => {
    expect(outsideCountsSchema.parse(NO_COUNTS_SHOWN)).toEqual(NO_COUNTS_SHOWN)
  })
})
