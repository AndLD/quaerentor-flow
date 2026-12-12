import { DomainRuleViolation } from '../../src/items/domain-rule-violation.js'
import { normalizeLink } from '../../src/items/normalize-link.js'

describe('normalizeLink', () => {
  it.each([
    ['https://www.Example.com/news/1/', 'example.com/news/1'],
    ['http://example.com/news/1#comments', 'example.com/news/1'],
    ['https://example.com/news/1?utm_source=tg&fbclid=x&gclid=y', 'example.com/news/1'],
    ['https://example.com/news?b=2&a=1&utm_medium=social', 'example.com/news?a=1&b=2'],
    ['https://example.com:8443/', 'example.com:8443'],
    ['  https://example.com/Path  ', 'example.com/Path'],
    ['https://example.com/search?q=%D0%9D%D0%91%D0%A3', 'example.com/search?q=%D0%9D%D0%91%D0%A3']
  ])('normalizes %s', (link, normalized) => {
    expect(normalizeLink(link)).toBe(normalized)
  })

  it('gives two links to one page the same form', () => {
    expect(normalizeLink('https://www.example.com/a/?x=1&utm_campaign=z')).toBe(
      normalizeLink('http://example.com/a?x=1')
    )
  })

  it('refuses a text that is not a link', () => {
    expect(() => normalizeLink('not a link')).toThrow(new DomainRuleViolation('"not a link" is not a link'))
  })

  it('refuses a link that is not to a web page', () => {
    expect(() => normalizeLink('ftp://example.com/file')).toThrow('is not a link to a web page')
  })
})
