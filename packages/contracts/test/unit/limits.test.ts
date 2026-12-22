import { API_ERROR_CODE, API_ROUTES, limitsSchema, usageSchema, saveLimitPresetSchema } from '../../src/index.js'

const limits = {
  bots: 1,
  topicsPerBot: 2,
  runsPer24Hours: 2,
  fixedItemsPerBot: 0,
  retentionDays: 14,
  dataRequestTestsPerDay: 20
}

describe("a user's limits and usage", () => {
  it('are five whole numbers from zero', () => {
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

describe('a preset of limits to keep', () => {
  const none = {
    bots: null,
    topicsPerBot: null,
    runsPer24Hours: null,
    fixedItemsPerBot: null,
    retentionDays: null,
    dataRequestTestsPerDay: null
  }

  it('has a name and names at least one limit, a number or unlimited', () => {
    expect(saveLimitPresetSchema.safeParse({ name: ' Pilot ', limits: { ...none, bots: 3 } })).toMatchObject({
      success: true,
      data: { name: 'Pilot' }
    })
    expect(
      saveLimitPresetSchema.safeParse({ name: 'Pilot', limits: { ...none, retentionDays: 'unlimited' } }).success
    ).toBe(true)
    expect(saveLimitPresetSchema.safeParse({ name: 'Pilot', limits: none }).success).toBe(false)
    expect(saveLimitPresetSchema.safeParse({ name: ' ', limits: { ...none, bots: 3 } }).success).toBe(false)
    expect(saveLimitPresetSchema.safeParse({ name: 'x'.repeat(61), limits: { ...none, bots: 3 } }).success).toBe(false)
    expect(saveLimitPresetSchema.safeParse({ name: 'Pilot', limits: { ...none, bots: 'many' } }).success).toBe(false)
  })
})
