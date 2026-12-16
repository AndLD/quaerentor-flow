import type { NewsCandidate } from '@quaerentor/kernel'
import type { SelectedCandidate } from '../../../../src/writing/domain/selected-candidate.js'
import { CandidateFates } from '../../../../src/writing/application/candidate-fates.js'

const candidate = (title: string): NewsCandidate => ({
  title,
  link: `https://a.example/${title}`,
  source: 'a.example',
  summary: '',
  publishedAt: new Date(0),
  foundBy: ['tavily']
})

describe('the fates of the candidates of a run', () => {
  it('are those of the last step that judged each, by its place', () => {
    const [known, off, outside, skipped, twice, taken] = ['known', 'off', 'outside', 'skipped', 'twice', 'taken'].map(
      candidate
    ) as [NewsCandidate, NewsCandidate, NewsCandidate, NewsCandidate, NewsCandidate, NewsCandidate]
    const keep = (of: NewsCandidate, partId?: string): SelectedCandidate => ({
      candidate: of,
      placement: { topicId: 'economy', ...(partId !== undefined && { partId }) },
      importance: 3
    })
    const fates = new CandidateFates([known, off, outside, skipped, twice, taken])
    expect(fates.records()).toEqual([])

    fates.linksMatched([off, outside, skipped, twice, taken])
    const kept = [keep(twice), keep(taken, 'rates')]
    fates.selected({ kept, excluded: [{ candidate: off, group: 'war' }], outOfScope: [outside], unjudged: [skipped] })
    expect(fates.records().map(({ fate }) => fate)).toEqual([
      'same_link',
      'excluded',
      'out_of_scope',
      'unjudged',
      'kept',
      'kept'
    ])

    fates.deduplicated(kept, kept.slice(1))
    expect(fates.records().slice(4)).toEqual([
      { position: 4, fate: 'same_event', importance: 3, keptIn: { topicId: 'economy' } },
      { position: 5, fate: 'taken', importance: 3, keptIn: { topicId: 'economy', partId: 'rates' } }
    ])
    expect(fates.records()[1]).toEqual({ position: 1, fate: 'excluded', excludedGroup: 'war' })
  })
})
