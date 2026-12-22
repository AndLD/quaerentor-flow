import {
  FINISHED_RUN_STATES,
  publishes,
  REVIEW_STATE,
  REVIEW_WAITS_MS,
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

  it('ends a run whose post waits for review, was discarded or expired, and holds its post for 24 hours', () => {
    for (const state of [RUN_STATE.AwaitingReview, RUN_STATE.Discarded, RUN_STATE.Expired])
      expect(FINISHED_RUN_STATES).toContain(state)
    expect(Object.values(REVIEW_STATE)).toEqual(['waiting', 'published', 'discarded', 'expired'])
    expect(REVIEW_WAITS_MS).toBe(24 * 60 * 60 * 1000)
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
