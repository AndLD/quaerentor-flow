import { CANDIDATE_FATE, type CandidateFate } from '@quaerentor/kernel'
import { breakdownOf, type BrokenDownCandidate } from '../../../src/runs/domain/run-breakdown.js'

const candidate = (
  fate: CandidateFate,
  foundBy: readonly string[] = ['tavily'],
  more: Partial<BrokenDownCandidate> = {}
): BrokenDownCandidate => ({ topicId: 'energy', fate, foundBy, ...more })

describe('the breakdown of a run', () => {
  it('counts what became of the candidates of each topic and part, by the excluding group and by the source', () => {
    const [energy, rates, ...rest] = breakdownOf([
      candidate(CANDIDATE_FATE.SameLink),
      candidate(CANDIDATE_FATE.Excluded, ['rss:a.example'], { excludedGroup: 'war' }),
      candidate(CANDIDATE_FATE.Excluded, ['tavily'], { excludedGroup: 'war' }),
      candidate(CANDIDATE_FATE.Excluded, ['tavily'], { excludedGroup: 'sport' }),
      candidate(CANDIDATE_FATE.Taken, ['tavily'], { partId: 'rates' }),
      candidate(CANDIDATE_FATE.OutOfScope),
      candidate(CANDIDATE_FATE.Unjudged),
      candidate(CANDIDATE_FATE.Kept),
      candidate(CANDIDATE_FATE.SameEvent),
      candidate(CANDIDATE_FATE.Taken, ['tavily', 'rss:a.example']),
      candidate(CANDIDATE_FATE.Found)
    ])

    expect(rest).toEqual([])
    expect(energy).toMatchObject({
      topicId: 'energy',
      found: 10,
      sameLinks: 1,
      excluded: 3,
      outOfScope: 1,
      unjudged: 1,
      kept: 3,
      sameEvents: 1,
      taken: 1
    })
    expect([...(energy?.byGroup ?? [])]).toEqual([
      ['war', 2],
      ['sport', 1]
    ])
    expect([...(energy?.bySource ?? [])]).toEqual([
      ['tavily', 9],
      ['rss:a.example', 2]
    ])
    expect(rates).toMatchObject({ partId: 'rates', found: 1, kept: 1, taken: 1 })
  })

  it('has no topic for a run with no candidate', () => {
    expect(breakdownOf([])).toEqual([])
  })
})
