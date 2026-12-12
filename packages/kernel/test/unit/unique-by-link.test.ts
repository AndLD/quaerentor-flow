import { uniqueByLink } from '../../src/items/unique-by-link.js'

describe('uniqueByLink', () => {
  it('keeps the first item of each normalized link, in order, with its normalized link', () => {
    const items = [
      { name: 'a', link: 'https://www.example.com/story/?utm_source=telegram' },
      { name: 'b', link: 'https://example.com/other' },
      { name: 'c', link: 'http://example.com/story#comments' },
      { name: 'd', link: 'https://example.com/story?id=2' }
    ]

    expect(uniqueByLink(items)).toEqual([
      { item: items[0], normalizedLink: 'example.com/story' },
      { item: items[1], normalizedLink: 'example.com/other' },
      { item: items[3], normalizedLink: 'example.com/story?id=2' }
    ])
  })

  it('leaves out an item whose link is not a link to a web page', () => {
    const items = [{ link: 'not a link' }, { link: 'ftp://example.com/file' }, { link: 'https://example.com/a' }]

    expect(uniqueByLink(items).map(({ item }) => item)).toEqual([items[2]])
  })

  it('is empty for no items', () => {
    expect(uniqueByLink([])).toEqual([])
  })
})
