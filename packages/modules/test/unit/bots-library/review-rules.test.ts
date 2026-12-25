import { REVIEW_BASIS } from '@quaerentor/contracts'
import { holdingFor } from '../../../src/bots-library/application/review-rules.js'
import type { StoredReviewRule } from '../../../src/bots-library/application/review-settings-store.js'

const VIP = 'tag-vip'
const TRIAL = 'tag-trial'
const rule = (id: string, tagIds: string[], review: boolean): StoredReviewRule => ({ id, tagIds, review })
const user = (paidPlan: boolean, ...tagIds: string[]): { paidPlan: boolean; tagIds: Set<string> } => ({
  paidPlan,
  tagIds: new Set(tagIds)
})

describe('which value of the review holds for a user (task 25.10)', () => {
  it('is off for everyone while nothing is set', () => {
    for (const paidPlan of [false, true]) {
      expect(holdingFor({ unpaid: false, paid: false, rules: [] }, user(paidPlan, VIP))).toMatchObject({
        review: false
      })
    }
  })

  it('takes the value for the plan: one for the users without a paid plan and another for those with one', () => {
    const settings = { unpaid: true, paid: false, rules: [] }

    expect(holdingFor(settings, user(false))).toEqual({ review: true, basis: REVIEW_BASIS.Unpaid, rule: null })
    expect(holdingFor(settings, user(true))).toEqual({ review: false, basis: REVIEW_BASIS.Paid, rule: null })
    expect(holdingFor({ ...settings, unpaid: false, paid: true }, user(true))).toMatchObject({
      review: true,
      basis: REVIEW_BASIS.Paid
    })
  })

  it('puts a rule by tags above the plan, to free a user from the review or to ask it of one', () => {
    const frees = rule('frees', [VIP], false)
    const asks = rule('asks', [TRIAL], true)

    expect(holdingFor({ unpaid: true, paid: false, rules: [frees] }, user(false, VIP))).toEqual({
      review: false,
      basis: REVIEW_BASIS.Tags,
      rule: frees
    })
    expect(holdingFor({ unpaid: false, paid: false, rules: [asks] }, user(true, TRIAL))).toEqual({
      review: true,
      basis: REVIEW_BASIS.Tags,
      rule: asks
    })
    // A user the rules do not fit has the value of their plan
    expect(holdingFor({ unpaid: true, paid: false, rules: [frees, asks] }, user(false))).toMatchObject({
      review: true,
      basis: REVIEW_BASIS.Unpaid
    })
  })

  it('holds the first rule that fits when several do, in the order of the admin', () => {
    const first = rule('first', [VIP], false)
    const second = rule('second', [VIP, TRIAL], true)

    expect(holdingFor({ unpaid: false, paid: false, rules: [first, second] }, user(false, VIP, TRIAL)).rule).toBe(first)
    expect(holdingFor({ unpaid: false, paid: false, rules: [second, first] }, user(false, VIP, TRIAL)).rule).toBe(
      second
    )
  })

  it('needs every tag of a rule: a set of two tags of which the user has one does not fit', () => {
    const both = rule('both', [VIP, TRIAL], true)

    expect(holdingFor({ unpaid: false, paid: false, rules: [both] }, user(false, VIP))).toMatchObject({
      review: false,
      basis: REVIEW_BASIS.Unpaid
    })
    expect(holdingFor({ unpaid: false, paid: false, rules: [both] }, user(false, VIP, TRIAL, 'other')).rule).toBe(both)
  })

  it('never fits a rule that names no tag, which would fit everyone', () => {
    expect(
      holdingFor({ unpaid: false, paid: false, rules: [rule('empty', [], true)] }, user(false, VIP))
    ).toMatchObject({
      review: false,
      rule: null
    })
  })
})
