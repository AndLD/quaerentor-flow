import type { IncludedTopic } from '../../../../src/search/domain/search-criteria.js'
import { hasTerm, termsOf } from '../../../../src/search/domain/topic-terms.js'

const economy: IncludedTopic = {
  topicId: 'economy',
  words: ['НБУ', 'курс валют'],
  queries: ['економіка України курс гривні НБУ', 'пенсії соцвиплати Україна']
}
const army: IncludedTopic = {
  topicId: 'armed-forces',
  words: ['ЗСУ'],
  queries: ['ЗСУ озброєння пакет допомоги Україні']
}

describe('the terms of a query', () => {
  it('are the words of its placement and the words of the query that no other placement’s queries have, once each', () => {
    expect(termsOf(economy, 'економіка України курс гривні НБУ', [economy, army])).toEqual([
      'НБУ',
      'курс валют',
      'економіка',
      'курс',
      'гривні'
    ])
  })

  it('leave out a word whose root another placement’s queries have', () => {
    expect(termsOf(army, 'український спорт', [army, economy])).toEqual(['ЗСУ', 'спорт'])
  })

  it('keep a word that only the other queries of the same placement have, and leave out the words of three letters or fewer', () => {
    expect(termsOf(economy, 'пенсії та соцвиплати', [economy])).toEqual(['НБУ', 'курс валют', 'пенсії', 'соцвиплати'])
  })
})

describe('an item has a term', () => {
  it.each([
    ['the word as it is', 'НБУ зберіг облікову ставку', ['НБУ']],
    ['another case of the word', 'Нацбанк: курс гривні зміцнився', ['гривня']],
    ['another case and letter case', 'Пенсію підвищать з березня', ['пенсії']],
    ['a word that starts with the term', 'Законопроєкт ухвалили', ['закон']],
    ['a phrase whose words follow each other', 'Перетин кордону для чоловіків', ['перетин кордону']],
    ['a word with another apostrophe', "Об'єднання громад", ['об’єднання']]
  ])('matches %s', (_case, text, terms) => {
    expect(hasTerm(text, terms)).toBe(true)
  })

  it.each([
    ['no term', 'Погода на вихідні', ['НБУ', 'гривня']],
    ['a term inside a word, not at its start', 'Ухвалено закон', ['кон']],
    ['the words of a phrase apart', 'Перетин тут, а кордону там', ['перетин кордону']],
    ['no terms at all', 'НБУ', []],
    ['an empty term', 'НБУ', ['  ']]
  ])('does not match %s', (_case, text, terms) => {
    expect(hasTerm(text, terms)).toBe(false)
  })
})
