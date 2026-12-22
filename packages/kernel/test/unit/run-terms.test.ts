import {
  FINISHED_RUN_STATES,
  publishes,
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
