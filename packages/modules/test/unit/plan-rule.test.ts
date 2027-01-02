import { coversPlan, planSize, planToHold } from '../../src/billing/application/plan-rule.js'

describe("the rule of a user's plan (task 17.6)", () => {
  it('is the biggest plan a user holds, else Free', () => {
    expect(planToHold([])).toBe('free')
    expect(planToHold(['plus'])).toBe('plus')
    expect(planToHold(['plus', 'pro'])).toBe('pro')
    expect(planToHold(['pro', 'plus', 'free'])).toBe('pro')
  })

  it('puts the custom plan over the paid ones, so that no subscription takes over what an admin gave', () => {
    expect(planToHold(['pro', 'custom'])).toBe('custom')
    expect(planToHold(['custom', 'plus'])).toBe('custom')
    expect(planSize('custom')).toBeGreaterThan(planSize('pro'))
  })

  it('reads a plan that the code does not know as the smallest, so it never outweighs Free', () => {
    expect(planToHold(['gold'])).toBe('free')
    expect(planToHold(['gold', 'plus'])).toBe('plus')
  })

  it('tells whether a plan held for nothing covers one that would be paid for', () => {
    expect(coversPlan('pro', 'plus')).toBe(true)
    expect(coversPlan('pro', 'pro')).toBe(true)
    expect(coversPlan('plus', 'pro')).toBe(false)
    expect(coversPlan('custom', 'pro')).toBe(true)
    expect(coversPlan('free', 'plus')).toBe(false)
  })
})
