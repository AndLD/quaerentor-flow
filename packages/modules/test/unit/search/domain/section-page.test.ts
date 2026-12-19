import { isSectionPage } from '../../../../src/search/domain/section-page.js'

describe('isSectionPage', () => {
  it.each([
    ['the home page', 'https://www.epravda.com.ua/'],
    ['a numbered page of a list', 'https://vycherpno.ck.ua/news/page/15695/'],
    ['a list numbered by its query', 'https://example.ua/novyny?page=3'],
    ['a list numbered as by Bitrix', 'https://example.ua/novyny/?PAGEN_1=2'],
    ['a section', 'https://www.epravda.com.ua/news/'],
    ['a section with a two-word name', 'https://www.ukrinform.ua/rubric-economy'],
    ['a tag', 'https://www.unian.ua/tag/2026-rik-ekonomika'],
    ['a category', 'https://example.ua/category/ekonomika-ukrayiny-sogodni-novyny'],
    ['a section in Cyrillic', 'https://example.ua/%D0%B5%D0%BA%D0%BE%D0%BD%D0%BE%D0%BC%D1%96%D0%BA%D0%B0']
  ])('is true for %s', (_case, link) => {
    expect(isSectionPage(link)).toBe(true)
  })

  it.each([
    ['an article with an id', 'https://www.pravda.com.ua/news/2026/12/04/7512345/'],
    ['an article with an id in its slug', 'https://www.unian.ua/economics/finance/kurs-dolara-13212345.html'],
    ['an article with a date in its path', 'https://news.example.ua/2026/12/01/tax-code'],
    ['an article with a slug of three words', 'https://hromadske.ua/posts/zelenskyi-pidpysav-zakon'],
    [
      'an article with a Cyrillic slug',
      'https://example.ua/%D0%BD%D0%BE%D0%B2%D0%B8%D0%B9-%D0%B3%D1%80%D0%B0%D1%84%D1%96%D0%BA-%D0%B2%D1%96%D0%B4%D0%BA%D0%BB%D1%8E%D1%87%D0%B5%D0%BD%D1%8C'
    ],
    ['a link with a malformed escape and an id', 'https://example.ua/%E0%A4%A/123'],
    ['a text that is not an address', 'not a link']
  ])('is false for %s', (_case, link) => {
    expect(isSectionPage(link)).toBe(false)
  })
})
