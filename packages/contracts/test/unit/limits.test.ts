import { API_ERROR_CODE, API_ROUTES, LIMIT, limitsSchema, usageSchema } from '../../src/index.js'

const limits = { bots: 1, topicsPerBot: 2, runsPer24Hours: 2, fixedItemsPerBot: 0, retentionDays: 14 }

describe("a user's limits and usage", () => {
  it('name the five limits of a plan, each a whole number from zero', () => {
    expect(Object.values(LIMIT).sort()).toEqual(Object.keys(limits).sort())
    expect(limitsSchema.parse(limits)).toEqual(limits)
    expect(limitsSchema.safeParse({ ...limits, bots: -1 }).success).toBe(false)
    expect(limitsSchema.safeParse({ ...limits, bots: 1.5 }).success).toBe(false)
    expect(limitsSchema.safeParse({ bots: 1 }).success).toBe(false)
  })

  it('hold the plan, the limits, the bots used and the runs used and left', () => {
    const usage = { plan: 'free', limits, botsUsed: 1, runsUsed: 2, runsLeft: 0 }

    expect(usageSchema.parse(usage)).toEqual(usage)
    expect(usageSchema.safeParse({ ...usage, runsLeft: -1 }).success).toBe(false)
  })

  it('are served by a route and refused by four codes', () => {
    expect(API_ROUTES.getLimits).toMatchObject({ method: 'get', path: '/account/limits' })
    expect([
      API_ERROR_CODE.BotLimit,
      API_ERROR_CODE.TopicLimit,
      API_ERROR_CODE.FixedItemLimit,
      API_ERROR_CODE.RetentionLimit
    ]).toEqual(['bot_limit', 'topic_limit', 'fixed_item_limit', 'retention_limit'])
  })
})
