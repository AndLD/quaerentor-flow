import type { IncludedTopic } from '../../../../src/search/domain/search-criteria.js'
import { searchQueriesOf } from '../../../../src/search/domain/search-query.js'

const economy: IncludedTopic = {
  topicId: 'economy',
  words: ['НБУ', 'інфляція'],
  queries: ['курс гривні НБУ', 'пенсії Україна']
}
const cities: IncludedTopic = { topicId: 'local', partId: 'cities', words: ['Київрада'], queries: ['Київрада рішення'] }

describe('the searches of a run', () => {
  it('are every query of every placement, in the order of the criteria, each with its placement and its terms', () => {
    expect(searchQueriesOf([economy, cities])).toEqual([
      { placement: economy, query: 'курс гривні НБУ', terms: ['НБУ', 'інфляція', 'курс', 'гривні'] },
      { placement: economy, query: 'пенсії Україна', terms: ['НБУ', 'інфляція', 'пенсії', 'україна'] },
      { placement: cities, query: 'Київрада рішення', terms: ['Київрада', 'рішення'] }
    ])
  })

  it('send the queries as the owner wrote them, never the words of the selection', () => {
    const queries = searchQueriesOf([economy]).map(({ query }) => query)
    expect(queries.some((query) => query.includes('інфляція'))).toBe(false)
  })

  it('are none for no placement', () => {
    expect(searchQueriesOf([])).toEqual([])
  })
})
