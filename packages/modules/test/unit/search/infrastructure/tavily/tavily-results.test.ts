import { createTimeWindow } from '@quaerentor/kernel'
import {
  candidatesInWindow,
  MAX_SUMMARY_LENGTH,
  type TavilyResult
} from '../../../../../src/search/infrastructure/tavily/tavily-results.js'

const window = createTimeWindow(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-01T12:00:00Z'))

const result = (overrides: Partial<TavilyResult>): TavilyResult => ({
  title: ' A title ',
  url: 'https://news.example.ua/2026/12/01/a',
  content: 'A snippet',
  published_date: '2026-12-01T06:00:00Z',
  ...overrides
})

describe('candidatesInWindow', () => {
  it('maps a result to a candidate with the host as its source', () => {
    expect(candidatesInWindow([result({})], window)).toEqual([
      {
        title: 'A title',
        link: 'https://news.example.ua/2026/12/01/a',
        source: 'news.example.ua',
        summary: 'A snippet',
        publishedAt: new Date('2026-12-01T06:00:00Z')
      }
    ])
  })

  it('drops a result whose link is a section page rather than an article (issue I-9)', () => {
    const section = result({ url: 'https://vycherpno.ck.ua/news/page/15695/' })
    const article = result({ url: 'https://www.pravda.com.ua/news/2026/12/01/7512345/' })
    expect(candidatesInWindow([section, article], window).map(({ link }) => link)).toEqual([article.url])
  })

  it('keeps the start of the window and drops its end', () => {
    const atStart = result({ published_date: '2026-12-01T00:00:00Z' })
    const atEnd = result({ published_date: '2026-12-01T12:00:00Z' })
    expect(candidatesInWindow([atStart, atEnd], window)).toHaveLength(1)
  })

  it('drops a result with no date, a bad date or a date outside the window', () => {
    const dropped = [
      result({ published_date: null }),
      result({ published_date: undefined }),
      result({ published_date: 'yesterday' }),
      result({ published_date: '2026-11-30T23:59:59Z' })
    ]
    expect(candidatesInWindow(dropped, window)).toEqual([])
  })

  it('cuts the snippet to the longest summary', () => {
    const [candidate] = candidatesInWindow([result({ content: 'я'.repeat(MAX_SUMMARY_LENGTH + 50) })], window)
    expect(candidate?.summary).toHaveLength(MAX_SUMMARY_LENGTH)
  })
})
