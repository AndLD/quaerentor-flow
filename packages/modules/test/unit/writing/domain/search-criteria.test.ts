import type { SearchCriteria } from '../../../../src/writing/domain/search-criteria.js'
import { criteriaMismatches, withFixedItemSubjects } from '../../../../src/writing/domain/search-criteria.js'
import type { Topic } from '../../../../src/writing/domain/topic.js'
import { aFilledFixedItem } from '../../../support/writing/builders/fixed-item.js'

const topics: Topic[] = [
  { id: 'economy', name: 'Економіка', parts: [] },
  {
    id: 'local',
    name: 'Локальні',
    parts: [
      { id: 'cities', name: 'Міста та влада' },
      { id: 'systemic', name: 'Системні зміни' }
    ]
  }
]
const criteria: SearchCriteria = {
  scope: 'Україна',
  include: [
    { topicId: 'economy', words: ['НБУ'], queries: ['запит'] },
    { topicId: 'local', partId: 'cities', words: ['Київрада'], queries: ['запит'] },
    { topicId: 'local', partId: 'systemic', words: ['тарифи'], queries: ['запит'] }
  ],
  exclude: []
}

describe('criteriaMismatches', () => {
  it('finds none when every topic and part has its words once', () => {
    expect(criteriaMismatches(criteria, topics)).toEqual([])
  })

  it('names a topic with no words', () => {
    expect(criteriaMismatches({ ...criteria, include: criteria.include.slice(1) }, topics)).toEqual([
      'the topic "economy" has no words to include'
    ])
  })

  it('names a part with no words, and the topic named without its part', () => {
    const include = [
      criteria.include[0],
      { topicId: 'local', words: ['Київ'], queries: ['запит'] },
      criteria.include[2]
    ].flatMap((entry) => (entry === undefined ? [] : [entry]))
    expect(criteriaMismatches({ ...criteria, include }, topics)).toEqual([
      'the topic "local/cities" has no words to include',
      '"local" is not a topic of the topic list'
    ])
  })

  it('names a topic with its words twice', () => {
    const include = [...criteria.include, { topicId: 'economy', words: ['МВФ'], queries: ['запит'] }]
    expect(criteriaMismatches({ ...criteria, include }, topics)).toEqual([
      'the topic "economy" has its words more than once'
    ])
  })
})

describe('withFixedItemSubjects (task 8.6)', () => {
  it('adds the subject of each filled fixed item as an excluding group, and leaves criteria with none as they are', () => {
    expect(withFixedItemSubjects(criteria, [])).toBe(criteria)
    expect(withFixedItemSubjects(criteria, [aFilledFixedItem({ subject: ['курс долара'] })]).exclude).toEqual([
      ...criteria.exclude,
      { group: 'fixed:nbu-rates', words: ['курс долара'] }
    ])
  })
})
