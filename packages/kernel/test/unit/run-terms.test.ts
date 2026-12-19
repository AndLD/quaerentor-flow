import { FINISHED_RUN_STATES, RUN_STAGES, RUN_STATE } from '../../src/index.js'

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
})
