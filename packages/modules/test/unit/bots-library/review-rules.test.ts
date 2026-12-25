import { REVIEW_BASIS } from '@quaerentor/contracts'
import { holdingFor } from '../../../src/bots-library/application/review-rules.js'
import type {
  StoredReviewRule,
  StoredReviewSettings
} from '../../../src/bots-library/application/review-settings-store.js'

const VIP = 'tag-vip'
const TRIAL = 'tag-trial'
const NONE = { unpaid: false, unpaidUpdates: false, paid: false, paidUpdates: false, rules: [] } as const
const rule = (id: string, tagIds: string[], review: boolean, reviewUpdates = false): StoredReviewRule => ({
  id,
  tagIds,
  review,
  reviewUpdates
})
const user = (paidPlan: boolean, ...tagIds: string[]): { paidPlan: boolean; tagIds: Set<string> } => ({
  paidPlan,
  tagIds: new Set(tagIds)
})
const settings = (change: Partial<StoredReviewSettings>): Pick<StoredReviewSettings, keyof typeof NONE> => ({
  ...NONE,
  ...change
})

describe('which value of the review holds for a user (task 25.10, I-199)', () => {
  it('is off for everyone while nothing is set, for the first publishing and for the updates', () => {
    for (const paidPlan of [false, true]) {
      expect(holdingFor(NONE, user(paidPlan, VIP))).toMatchObject({ review: false, reviewUpdates: false })
    }
  })

  it('takes the two values for the plan: one pair for the users without a paid plan and another for those with one', () => {
    const plans = settings({ unpaid: true, unpaidUpdates: false, paid: false, paidUpdates: true })

    expect(holdingFor(plans, user(false))).toEqual({
      review: true,
      reviewUpdates: false,
      basis: REVIEW_BASIS.Unpaid,
      rule: null
    })
    expect(holdingFor(plans, user(true))).toEqual({
      review: false,
      reviewUpdates: true,
      basis: REVIEW_BASIS.Paid,
      rule: null
    })
  })

  it('has each of the four combinations of the two checkboxes, for a plan', () => {
    for (const review of [false, true]) {
      for (const updates of [false, true]) {
        expect(holdingFor(settings({ unpaid: review, unpaidUpdates: updates }), user(false))).toMatchObject({
          review,
          reviewUpdates: updates
        })
        expect(holdingFor(settings({ paid: review, paidUpdates: updates }), user(true))).toMatchObject({
          review,
          reviewUpdates: updates
        })
      }
    }
  })

  it('has each of the four combinations in a rule by tags, and the rule gives both values at once', () => {
    for (const review of [false, true]) {
      for (const updates of [false, true]) {
        const fits = rule('fits', [VIP], review, updates)
        expect(
          holdingFor(settings({ unpaid: !review, unpaidUpdates: !updates, rules: [fits] }), user(false, VIP))
        ).toEqual({
          review,
          reviewUpdates: updates,
          basis: REVIEW_BASIS.Tags,
          rule: fits
        })
      }
    }
  })

  it('puts a rule by tags above the plan, to free a user from the review or to ask it of one', () => {
    const frees = rule('frees', [VIP], false)
    const asks = rule('asks', [TRIAL], true, true)

    expect(holdingFor(settings({ unpaid: true, unpaidUpdates: true, rules: [frees] }), user(false, VIP))).toEqual({
      review: false,
      reviewUpdates: false,
      basis: REVIEW_BASIS.Tags,
      rule: frees
    })
    expect(holdingFor(settings({ rules: [asks] }), user(true, TRIAL))).toEqual({
      review: true,
      reviewUpdates: true,
      basis: REVIEW_BASIS.Tags,
      rule: asks
    })
    // A user the rules do not fit has the value of their plan
    expect(holdingFor(settings({ unpaid: true, rules: [frees, asks] }), user(false))).toMatchObject({
      review: true,
      reviewUpdates: false,
      basis: REVIEW_BASIS.Unpaid
    })
  })

  it('holds the first rule that fits when several do, in the order of the admin', () => {
    const first = rule('first', [VIP], false)
    const second = rule('second', [VIP, TRIAL], true)

    expect(holdingFor(settings({ rules: [first, second] }), user(false, VIP, TRIAL)).rule).toBe(first)
    expect(holdingFor(settings({ rules: [second, first] }), user(false, VIP, TRIAL)).rule).toBe(second)
  })

  it('needs every tag of a rule: a set of two tags of which the user has one does not fit', () => {
    const both = rule('both', [VIP, TRIAL], true)

    expect(holdingFor(settings({ rules: [both] }), user(false, VIP))).toMatchObject({
      review: false,
      basis: REVIEW_BASIS.Unpaid
    })
    expect(holdingFor(settings({ rules: [both] }), user(false, VIP, TRIAL, 'other')).rule).toBe(both)
  })

  it('never fits a rule that names no tag, which would fit everyone', () => {
    expect(holdingFor(settings({ rules: [rule('empty', [], true, true)] }), user(false, VIP))).toMatchObject({
      review: false,
      reviewUpdates: false,
      rule: null
    })
  })
})
