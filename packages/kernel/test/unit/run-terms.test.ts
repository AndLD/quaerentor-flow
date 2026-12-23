import {
  FINISHED_RUN_STATES,
  publishes,
  DEFAULT_REVIEW_RULES,
  REVIEW_AT_END,
  REVIEW_RULE_PROBLEM,
  REVIEW_STATE,
  REVIEW_WAIT_HOURS,
  reviewRuleProblem,
  reviewWaitEnds,
  RUN_STAGES,
  RUN_STATE,
  RUN_TRIGGER,
  sendsPost,
  ServiceKeysExhausted
} from '../../src/index.js'

describe('the words of a run', () => {
  it('name the stages in order, and every state a run ends in', () => {
    expect(RUN_STAGES).toEqual(['search', 'writing', 'publishing'])
    expect(Object.values(RUN_STATE).filter((state) => !FINISHED_RUN_STATES.includes(state))).toEqual([
      'queued',
      'searching',
      'writing',
      'publishing'
    ])
  })

  it('ends a run whose post waits for review, was discarded or expired, ', () => {
    for (const state of [RUN_STATE.AwaitingReview, RUN_STATE.Discarded, RUN_STATE.Expired])
      expect(FINISHED_RUN_STATES).toContain(state)
    expect(Object.values(REVIEW_STATE)).toEqual(['waiting', 'published', 'discarded', 'expired'])
  })

  it('holds a post for a day under the default rules, with no expiry and no freeing', () => {
    expect(DEFAULT_REVIEW_RULES).toEqual({ waitHours: 24, noExpiry: false, atEnd: 'drop', freeItems: false })
    expect(REVIEW_WAIT_HOURS).toEqual({ Min: 1, Max: 168, Default: 24 })
    expect(reviewWaitEnds(new Date('2026-12-01T10:00:00Z'), 24)).toEqual(new Date('2026-12-02T10:00:00Z'))
    expect(reviewWaitEnds(new Date('2026-12-01T10:00:00Z'), 1)).toEqual(new Date('2026-12-01T11:00:00Z'))
  })

  it('refuses the rules that do not fit together, with the reason', () => {
    const rules = DEFAULT_REVIEW_RULES
    expect(reviewRuleProblem(rules)).toBeUndefined()
    expect(reviewRuleProblem({ ...rules, atEnd: REVIEW_AT_END.Publish })).toBeUndefined()
    expect(reviewRuleProblem({ ...rules, freeItems: true })).toBeUndefined()
    expect(reviewRuleProblem({ ...rules, noExpiry: true })).toBeUndefined()
    expect(reviewRuleProblem({ ...rules, noExpiry: true, atEnd: REVIEW_AT_END.Publish })).toBe(
      REVIEW_RULE_PROBLEM.NoExpiryHasNoEnd
    )
    expect(reviewRuleProblem({ ...rules, noExpiry: true, freeItems: true })).toBe(
      REVIEW_RULE_PROBLEM.NoExpiryFreesNothing
    )
    expect(reviewRuleProblem({ ...rules, atEnd: REVIEW_AT_END.Publish, freeItems: true })).toBe(
      REVIEW_RULE_PROBLEM.PublishedIsNotFreed
    )
  })

  it('publishes no preview and no test run', () => {
    expect(Object.values(RUN_TRIGGER).filter(publishes)).toEqual(['scheduled', 'manual'])
  })

  it('sends the post of a run that publishes and of a channel test, and of no preview or test run', () => {
    expect(Object.values(RUN_TRIGGER).filter(sendsPost)).toEqual(['scheduled', 'manual', 'channel_test'])
    expect(publishes(RUN_TRIGGER.ChannelTest)).toBe(false)
  })

  it('says of which provider the service has no key left', () => {
    const error = new ServiceKeysExhausted('gemini')
    expect(error).toMatchObject({ name: 'ServiceKeysExhausted', provider: 'gemini' })
    expect(error.message).toBe('the service has no key of gemini with room left')
  })
})
