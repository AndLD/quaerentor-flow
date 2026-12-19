import { mergeFoundItems } from '../../../../src/search/domain/merge-found-items.js'
import type { FoundItems } from '@quaerentor/kernel'

const found = (link: string, title = link): FoundItems => ({
  title,
  link,
  source: new URL(link).hostname,
  summary: `Коротко: ${title}`,
  publishedAt: new Date('2026-12-01T09:00:00Z')
})

describe('mergeFoundItems', () => {
  it('counts an item that names its finder, an outlet’s feed, under that id rather than its source’s, and keeps the name off the candidate', () => {
    const merged = mergeFoundItems(
      [
        { sourceId: 'tavily', found: [found('https://pravda.com.ua/news/1')] },
        {
          sourceId: 'rss',
          found: [
            { ...found('https://pravda.com.ua/news/1'), finder: 'rss:pravda.com.ua' },
            { ...found('https://nv.ua/a'), finder: 'rss:nv.ua' }
          ]
        }
      ],
      []
    )

    expect(merged.map(({ foundBy }) => foundBy)).toEqual([['tavily', 'rss:pravda.com.ua'], ['rss:nv.ua']])
    expect(merged.some((candidate) => 'finder' in candidate)).toBe(false)
  })

  it('keeps one candidate for a link, the first source’s, with every source that found it', () => {
    const merged = mergeFoundItems(
      [
        { sourceId: 'tavily', found: [found('https://pravda.com.ua/news/1', 'від Tavily'), found('https://nv.ua/a')] },
        {
          sourceId: 'rss',
          found: [found('http://www.pravda.com.ua/news/1/?utm_source=rss', 'від RSS'), found('https://unian.ua/b')]
        },
        { sourceId: 'google', found: [found('https://nv.ua/a#top')] }
      ],
      []
    )

    expect(merged.map(({ title, foundBy }) => [title, foundBy])).toEqual([
      ['від Tavily', ['tavily', 'rss']],
      ['https://nv.ua/a', ['tavily', 'google']],
      ['https://unian.ua/b', ['rss']]
    ])
  })

  it('names a source once when it found the same link twice', () => {
    const merged = mergeFoundItems(
      [{ sourceId: 'tavily', found: [found('https://nv.ua/a'), found('https://nv.ua/a/')] }],
      []
    )
    expect(merged.map(({ foundBy }) => foundBy)).toEqual([['tavily']])
  })

  it('drops the candidates of a blocked domain and of its subdomains', () => {
    const merged = mergeFoundItems(
      [
        {
          sourceId: 'tavily',
          found: [
            found('https://ria.ru/a'),
            found('https://www.ria.ru/b'),
            found('https://news.ria.ru/c'),
            found('https://aria.ua/d')
          ]
        }
      ],
      ['ria.ru']
    )
    expect(merged.map(({ link }) => link)).toEqual(['https://aria.ua/d'])
  })

  it('keeps each candidate whose link is no web page as it is, for the same-link check to drop', () => {
    const odd = { ...found('https://nv.ua/a'), link: 'ftp://nv.ua/a' }
    const merged = mergeFoundItems(
      [
        { sourceId: 'tavily', found: [odd] },
        { sourceId: 'rss', found: [odd] }
      ],
      []
    )
    expect(merged.map(({ foundBy }) => foundBy)).toEqual([['tavily'], ['rss']])
  })

  it('is empty when no source found anything', () => {
    expect(mergeFoundItems([], [])).toEqual([])
    expect(mergeFoundItems([{ sourceId: 'tavily', found: [] }], [])).toEqual([])
  })
})
