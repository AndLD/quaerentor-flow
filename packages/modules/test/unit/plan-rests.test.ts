import type { BotConfiguration } from '@quaerentor/contracts'
import { NO_RESTS, withoutRests } from '../../src/bots/domain/plan-rests.js'

const configuration = {
  topics: [
    { id: 't1', name: 'One', parts: [], fixedItems: [{ id: 'i1' }, { id: 'i2' }] },
    { id: 't2', name: 'Two', parts: [], fixedItems: [] }
  ],
  include: [
    { topicId: 't1', words: ['w'], queries: ['q'] },
    { topicId: 't2', words: ['w'], queries: ['q'] }
  ]
} as unknown as BotConfiguration

describe('what a run takes when the plan leaves a topic out (task 17.9)', () => {
  it('takes everything where nothing rests', () => {
    expect(withoutRests(configuration, NO_RESTS)).toBe(configuration)
  })

  it('leaves out a topic with its queries, and the fixed items at rest of the topics that stay', () => {
    const run = withoutRests(configuration, { topics: ['t2'], items: ['t1/i2'] })

    expect(run.topics.map(({ id, fixedItems }) => [id, fixedItems.map(({ id: item }) => item)])).toEqual([
      ['t1', ['i1']]
    ])
    expect(run.include.map(({ topicId }) => topicId)).toEqual(['t1'])
    expect(configuration.topics).toHaveLength(2)
  })

  it('never leaves a bot with no topic: if all rest, it runs as it is', () => {
    expect(withoutRests(configuration, { topics: ['t1', 't2'], items: [] })).toBe(configuration)
  })
})
