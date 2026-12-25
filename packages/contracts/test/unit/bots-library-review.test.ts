import { randomUUID } from 'node:crypto'
import {
  MOST_REVIEW_RULES,
  MOST_TAGS_OF_A_REVIEW_RULE,
  reviewDecisionSchema,
  reviewSettingsSchema,
  saveReviewSettingsSchema
} from '../../src/index.js'

describe('the settings of the review before the bots library (task 25.10)', () => {
  const tag = (): string => randomUUID()

  it('hold the two values and the rules in their order, and nothing else', () => {
    expect(saveReviewSettingsSchema.safeParse({ basedOn: null, unpaid: false, paid: false, rules: [] }).success).toBe(
      true
    )
    expect(
      saveReviewSettingsSchema.safeParse({
        basedOn: '2026-12-25T10:00:00.000Z',
        unpaid: true,
        paid: false,
        rules: [{ id: randomUUID(), tagIds: [tag(), tag()], review: false }]
      }).success
    ).toBe(true)
    expect(saveReviewSettingsSchema.safeParse({ basedOn: null, unpaid: true, paid: false }).success).toBe(false)
    expect(saveReviewSettingsSchema.safeParse({ basedOn: null, unpaid: 'yes', paid: false, rules: [] }).success).toBe(
      false
    )
    expect(
      saveReviewSettingsSchema.safeParse({ basedOn: null, unpaid: true, paid: false, rules: [], other: 1 }).success
    ).toBe(false)
  })

  it('refuse a rule with no tag, which would fit every user, one with too many, and too many rules', () => {
    const settings = (rules: unknown): boolean =>
      saveReviewSettingsSchema.safeParse({ basedOn: null, unpaid: false, paid: false, rules }).success

    expect(settings([{ tagIds: [], review: true }])).toBe(false)
    expect(settings([{ tagIds: Array.from({ length: MOST_TAGS_OF_A_REVIEW_RULE + 1 }, tag), review: true }])).toBe(
      false
    )
    expect(settings([{ tagIds: ['VIP'], review: true }])).toBe(false)
    expect(settings(Array.from({ length: MOST_REVIEW_RULES }, () => ({ tagIds: [tag()], review: true })))).toBe(true)
    expect(settings(Array.from({ length: MOST_REVIEW_RULES + 1 }, () => ({ tagIds: [tag()], review: true })))).toBe(
      false
    )
  })

  it('say which settings they were read from, which is none while nothing was saved', () => {
    expect(saveReviewSettingsSchema.safeParse({ unpaid: false, paid: false, rules: [] }).success).toBe(false)
    expect(
      saveReviewSettingsSchema.safeParse({ basedOn: 'yesterday', unpaid: false, paid: false, rules: [] }).success
    ).toBe(false)
  })

  it('are answered with the tags to choose from, and a decision names the rule that holds', () => {
    const vip = { id: tag(), title: 'VIP', colour: 'amber' }
    const rule = { id: randomUUID(), tags: [vip], review: false }

    expect(
      reviewSettingsSchema.safeParse({
        unpaid: false,
        paid: false,
        rules: [rule],
        availableTags: [vip],
        updatedAt: null
      }).success
    ).toBe(true)
    expect(
      reviewSettingsSchema.safeParse({
        unpaid: false,
        paid: false,
        rules: [{ ...rule, tags: [] }],
        availableTags: [],
        updatedAt: null
      }).success
    ).toBe(false)
    expect(
      reviewDecisionSchema.safeParse({ review: false, basis: 'tags', rule, paidPlan: false, tags: [vip] }).success
    ).toBe(true)
    expect(
      reviewDecisionSchema.safeParse({ review: true, basis: 'unpaid', rule: null, paidPlan: false, tags: [] }).success
    ).toBe(true)
    expect(
      reviewDecisionSchema.safeParse({ review: true, basis: 'other', rule: null, paidPlan: false, tags: [] }).success
    ).toBe(false)
  })
})
