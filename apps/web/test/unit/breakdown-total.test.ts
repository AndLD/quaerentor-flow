import type { TopicBreakdown } from '@quaerentor/contracts'
import { totalOf } from '../../src/lib/runs/breakdown-total'

const row = (counts: Partial<TopicBreakdown>): TopicBreakdown => ({
  topicId: 't',
  name: 'T',
  found: 0,
  sameLinks: 0,
  outOfScope: 0,
  excluded: 0,
  unjudged: 0,
  kept: 0,
  sameEvents: 0,
  taken: 0,
  byGroup: [],
  bySource: [],
  ...counts
})

describe('the total of a run’s breakdown', () => {
  it('is nothing for no topic', () => {
    expect(totalOf([])).toEqual({
      found: 0,
      sameLinks: 0,
      outOfScope: 0,
      excluded: 0,
      unjudged: 0,
      kept: 0,
      sameEvents: 0,
      taken: 0,
      byGroup: [],
      bySource: []
    })
  })

  it('adds every count over the topics and the parts of a topic, each candidate under one row', () => {
    const total = totalOf([
      row({ found: 3, sameLinks: 1, excluded: 1, kept: 1, taken: 1 }),
      row({ partId: 'a', found: 4, outOfScope: 1, unjudged: 1, kept: 2, sameEvents: 1, taken: 1 }),
      row({ topicId: 'u', partId: 'b', found: 2, excluded: 2 })
    ])
    expect(total).toMatchObject({
      found: 9,
      sameLinks: 1,
      outOfScope: 1,
      excluded: 3,
      unjudged: 1,
      kept: 3,
      sameEvents: 1,
      taken: 2
    })
  })

  it('adds the groups and the sources by name, in the order they first appear, the fixed items as a group of no name', () => {
    const total = totalOf([
      row({ byGroup: [{ group: 'war', count: 1 }, { count: 2 }], bySource: [{ source: 'tavily', count: 3 }] }),
      row({
        byGroup: [{ count: 1 }, { group: 'war', count: 4 }, { group: 'ads', count: 1 }],
        bySource: [
          { source: 'rss', count: 1 },
          { source: 'tavily', count: 2 }
        ]
      })
    ])
    expect(total.byGroup).toEqual([{ group: 'war', count: 5 }, { count: 3 }, { group: 'ads', count: 1 }])
    expect(total.bySource).toEqual([
      { source: 'tavily', count: 5 },
      { source: 'rss', count: 1 }
    ])
  })
})
