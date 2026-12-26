import { LIBRARY_ORDER } from '@quaerentor/contracts'
import {
  chosenCount,
  DEFAULT_ORDER,
  isFiltered,
  libraryHref,
  libraryStateOf,
  queryOf,
  searchOf,
  withTagToggled
} from '../../src/lib/bots-library/library-query'

describe('the choice of a visitor in the address of the bots library (task 25.3)', () => {
  it('reads the search, the tags, the language, the order and the page', () => {
    const state = libraryStateOf({
      q: '  kyiv  ',
      tag: ['News', 'news', 'sport'],
      language: 'en',
      order: 'newest',
      page: '3'
    })

    expect(state).toEqual({ text: 'kyiv', tags: ['news', 'sport'], language: 'en', order: 'newest', page: 3 })
  })

  it('opens at the first page, by likes, with no filter, whatever is in the address that is no choice', () => {
    expect(libraryStateOf({})).toEqual({ text: '', tags: [], language: undefined, order: DEFAULT_ORDER, page: 1 })
    expect(libraryStateOf({ language: 'de', order: 'random', page: 'x', tag: ['', 'y'.repeat(30)] })).toEqual({
      text: '',
      tags: [],
      language: undefined,
      order: DEFAULT_ORDER,
      page: 1
    })
    expect(libraryStateOf({ page: ['0'] }).page).toBe(1)
    expect(libraryStateOf({ page: '2.5' }).page).toBe(1)
    expect(libraryStateOf({ q: 'x'.repeat(300) }).text).toHaveLength(100)
    expect(libraryStateOf({ tag: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }).tags).toHaveLength(5)
  })

  it('writes only what differs from the opening, so that the plain address is the library itself', () => {
    const open = libraryStateOf({})

    expect(libraryHref(open)).toBe('/bots-library')
    expect(libraryHref(open, { text: 'a b' })).toBe('/bots-library?q=a+b')
    expect(libraryHref(open, { tags: ['news', 'sport'], language: 'uk', order: LIBRARY_ORDER.LastRun })).toBe(
      '/bots-library?tag=news&tag=sport&language=uk&order=last-run'
    )
  })

  it('goes back to the first page with any change of the choice but the page', () => {
    const third = libraryStateOf({ q: 'x', page: '3' })

    expect(libraryHref(third, { language: 'en' })).toBe('/bots-library?q=x&language=en')
    expect(libraryHref(third, { page: 4 })).toBe('/bots-library?q=x&page=4')
    expect(queryOf(third)).toBe('?q=x&page=3')
  })

  it('round-trips through the address', () => {
    const state = libraryStateOf({ q: 'a&b=c', tag: ['x y'], language: 'ru', order: 'newest', page: '2' })
    const [, query = ''] = queryOf(state).split('?')

    expect(libraryStateOf(Object.fromEntries(new URLSearchParams(query)) as Record<string, string>)).toMatchObject({
      text: 'a&b=c',
      language: 'ru',
      order: 'newest',
      page: 2
    })
  })

  it('toggles a tag, and says what asks of the API', () => {
    const state = libraryStateOf({ tag: ['news'], language: 'en' })

    expect(withTagToggled(state, 'sport')).toEqual({ tags: ['news', 'sport'] })
    expect(withTagToggled(state, 'news')).toEqual({ tags: [] })
    expect(searchOf(state)).toEqual({ text: '', tags: ['news'], language: 'en', order: 'likes', page: 1 })
    expect(isFiltered(state)).toBe(true)
    expect(isFiltered(libraryStateOf({ order: 'newest', page: '2' }))).toBe(false)
  })

  it('counts what the filters hold: the tags, the language and an order that is not the opening one, and not the search or the page (I-215)', () => {
    expect(chosenCount(libraryStateOf({}))).toBe(0)
    expect(chosenCount(libraryStateOf({ q: 'kyiv', page: '3' }))).toBe(0)
    expect(chosenCount(libraryStateOf({ order: DEFAULT_ORDER }))).toBe(0)
    expect(chosenCount(libraryStateOf({ tag: ['news', 'sport'], language: 'en', order: 'newest' }))).toBe(4)
  })
})
