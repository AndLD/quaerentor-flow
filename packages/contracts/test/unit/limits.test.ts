import {
  API_ERROR_CODE,
  API_ROUTES,
  createBotIdeaSchema,
  IDEA_SENTENCE,
  limitOverrideSchema,
  limitsSchema,
  planLimitsSchema,
  SENTENCE_LENGTH,
  saveLimitPresetSchema,
  usageSchema
} from '../../src/index.js'

const limits = {
  bots: 1,
  topicsPerBot: 2,
  runsPer24Hours: 2,
  fixedItemsPerBot: 0,
  retentionDays: 14,
  dataRequestTestsPerDay: 20,
  sentenceLength: 500,
  guestsPerBot: 1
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
    dataRequestTestsPerDay: null,
    sentenceLength: null,
    guestsPerBot: null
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

describe('the longest sentence that a bot is set up from', () => {
  const none = {
    bots: null,
    topicsPerBot: null,
    runsPer24Hours: null,
    fixedItemsPerBot: null,
    retentionDays: null,
    dataRequestTestsPerDay: null,
    sentenceLength: null,
    guestsPerBot: null
  }
  const plan = {
    bots: 1,
    topicsPerBot: 2,
    runsPer24Hours: 2,
    fixedItemsPerBot: 0,
    retentionDays: 14,
    dataRequestTestsPerDay: 20,
    sentenceLength: 500,
    guestsPerBot: 1
  }

  it('starts at 500 and is at most 4000, the least being the shortest sentence that is taken', () => {
    expect(SENTENCE_LENGTH).toEqual({ min: 3, default: 500, max: 4000 })
    expect(IDEA_SENTENCE).toEqual({ min: 3, max: 4000 })
  })

  it.each([
    ['a limit that holds for a user', (value: unknown) => limitsSchema.safeParse({ ...limits, sentenceLength: value })],
    ['a limit of a plan', (value: unknown) => planLimitsSchema.safeParse({ ...plan, sentenceLength: value })],
    [
      'a limit raised for a user',
      (value: unknown) => limitOverrideSchema.safeParse({ ...none, sentenceLength: value })
    ],
    [
      'a limit of a preset',
      (value: unknown) => saveLimitPresetSchema.safeParse({ name: 'Long', limits: { ...none, sentenceLength: value } })
    ]
  ])('takes 3 and 4000 as %s, and refuses 4001, 2, a fraction and unlimited', (_name, parse) => {
    expect(parse(3).success).toBe(true)
    expect(parse(500).success).toBe(true)
    expect(parse(4000).success).toBe(true)
    for (const value of [4001, 2, 0, -1, 1.5, 'unlimited', '500', undefined]) {
      expect(parse(value).success).toBe(false)
    }
  })

  it('may be left out of a limit raised for a user and of a preset, as none, but never of a plan', () => {
    expect(limitOverrideSchema.safeParse(none).success).toBe(true)
    expect(planLimitsSchema.safeParse({ ...plan, sentenceLength: undefined }).success).toBe(false)
  })

  it('is refused by the route of a sentence, at 4001 for anyone, with a code of its own for a plan that allows less', () => {
    expect(createBotIdeaSchema.safeParse({ sentence: 'x'.repeat(4000), timeZone: 'Europe/Kyiv' }).success).toBe(true)
    expect(createBotIdeaSchema.safeParse({ sentence: 'x'.repeat(4001), timeZone: 'Europe/Kyiv' }).success).toBe(false)
    expect(API_ERROR_CODE.SentenceLimit).toBe('sentence_limit')
  })
})

describe('the people a bot is shared with (task 22.5)', () => {
  const plan = { ...limits }
  const none = {
    bots: null,
    topicsPerBot: null,
    runsPer24Hours: null,
    fixedItemsPerBot: null,
    retentionDays: null,
    dataRequestTestsPerDay: null,
    sentenceLength: null,
    guestsPerBot: null
  }

  it('is a number from none to 100 in every place a limit is held, and never unlimited', () => {
    for (const parse of [
      (value: unknown) => limitsSchema.safeParse({ ...limits, guestsPerBot: value }),
      (value: unknown) => planLimitsSchema.safeParse({ ...plan, guestsPerBot: value }),
      (value: unknown) => limitOverrideSchema.safeParse({ ...none, guestsPerBot: value }),
      (value: unknown) => saveLimitPresetSchema.safeParse({ name: 'Wide', limits: { ...none, guestsPerBot: value } })
    ]) {
      for (const value of [0, 1, 10, 100]) expect(parse(value).success).toBe(true)
      for (const value of [101, -1, 1.5, 'unlimited', '3', undefined]) expect(parse(value).success).toBe(false)
    }
  })

  it('has a code of its own for a bot that is shared with as many as the plan allows', () => {
    expect(API_ERROR_CODE.GuestsLimit).toBe('guests_limit')
  })
})
