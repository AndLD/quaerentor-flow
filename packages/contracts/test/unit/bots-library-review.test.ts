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
    expect(
      saveReviewSettingsSchema.safeParse({
        basedOn: null,
        unpaid: false,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: []
      }).success
    ).toBe(true)
    expect(
      saveReviewSettingsSchema.safeParse({
        basedOn: '2026-12-25T10:00:00.000Z',
        unpaid: true,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: [{ id: randomUUID(), tagIds: [tag(), tag()], review: false, reviewUpdates: true }]
      }).success
    ).toBe(true)
    expect(
      saveReviewSettingsSchema.safeParse({
        basedOn: null,
        unpaid: true,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false
      }).success
    ).toBe(false)
    expect(
      saveReviewSettingsSchema.safeParse({
        basedOn: null,
        unpaid: 'yes',
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: []
      }).success
    ).toBe(false)
    expect(
      saveReviewSettingsSchema.safeParse({
        basedOn: null,
        unpaid: true,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: [],
        other: 1
      }).success
    ).toBe(false)
  })

  it('refuse a rule with no tag, which would fit every user, one with too many, and too many rules', () => {
    const settings = (rules: unknown): boolean =>
      saveReviewSettingsSchema.safeParse({
        basedOn: null,
        unpaid: false,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules
      }).success

    expect(settings([{ tagIds: [], review: true, reviewUpdates: false }])).toBe(false)
    expect(
      settings([
        { tagIds: Array.from({ length: MOST_TAGS_OF_A_REVIEW_RULE + 1 }, tag), review: true, reviewUpdates: false }
      ])
    ).toBe(false)
    expect(settings([{ tagIds: ['VIP'], review: true, reviewUpdates: false }])).toBe(false)
    expect(
      settings(
        Array.from({ length: MOST_REVIEW_RULES }, () => ({ tagIds: [tag()], review: true, reviewUpdates: false }))
      )
    ).toBe(true)
    expect(
      settings(
        Array.from({ length: MOST_REVIEW_RULES + 1 }, () => ({ tagIds: [tag()], review: true, reviewUpdates: false }))
      )
    ).toBe(false)
  })

  it('have two values for each plan and each rule, the first publishing and the updates, and a settings body lacking one is refused (I-199)', () => {
    const rule = { tagIds: [tag()], review: true }

    expect(saveReviewSettingsSchema.safeParse({ basedOn: null, unpaid: true, paid: false, rules: [] }).success).toBe(
      false
    )
    expect(
      saveReviewSettingsSchema.safeParse({
        basedOn: null,
        unpaid: true,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: [rule]
      }).success
    ).toBe(false)
    expect(
      saveReviewSettingsSchema.safeParse({
        basedOn: null,
        unpaid: true,
        unpaidUpdates: true,
        paid: true,
        paidUpdates: false,
        rules: [{ ...rule, reviewUpdates: true }]
      }).success
    ).toBe(true)
  })

  it('say which settings they were read from, which is none while nothing was saved', () => {
    expect(
      saveReviewSettingsSchema.safeParse({
        unpaid: false,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: []
      }).success
    ).toBe(false)
    expect(
      saveReviewSettingsSchema.safeParse({
        basedOn: 'yesterday',
        unpaid: false,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: []
      }).success
    ).toBe(false)
  })

  it('are answered with the tags to choose from, and a decision names the rule that holds', () => {
    const vip = { id: tag(), title: 'VIP', colour: 'amber' }
    const rule = { id: randomUUID(), tags: [vip], review: false, reviewUpdates: true }

    expect(
      reviewSettingsSchema.safeParse({
        unpaid: false,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: [rule],
        availableTags: [vip],
        updatedAt: null
      }).success
    ).toBe(true)
    expect(
      reviewSettingsSchema.safeParse({
        unpaid: false,
        unpaidUpdates: false,
        paid: false,
        paidUpdates: false,
        rules: [{ ...rule, tags: [] }],
        availableTags: [],
        updatedAt: null
      }).success
    ).toBe(false)
    expect(
      reviewDecisionSchema.safeParse({
        review: false,
        reviewUpdates: true,
        basis: 'tags',
        rule,
        paidPlan: false,
        tags: [vip]
      }).success
    ).toBe(true)
    expect(
      reviewDecisionSchema.safeParse({
        review: true,
        reviewUpdates: false,
        basis: 'unpaid',
        rule: null,
        paidPlan: false,
        tags: []
      }).success
    ).toBe(true)
    expect(
      reviewDecisionSchema.safeParse({
        review: true,
        reviewUpdates: false,
        basis: 'other',
        rule: null,
        paidPlan: false,
        tags: []
      }).success
    ).toBe(false)
  })
})
