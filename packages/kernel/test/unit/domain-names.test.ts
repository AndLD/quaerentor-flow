import { isBlockedDomain, outletDomainOf } from '../../src/index.js'

describe('the domain an outlet is known by', () => {
  it.each([
    ['www.Example.com', 'example.com'],
    ['odesa.novyny.live', 'novyny.live'],
    ['expert.in.ua', 'expert.in.ua'],
    ['news.site.co.uk', 'site.co.uk'],
    ['someone.blogspot.com', 'someone.blogspot.com'],
    ['127.0.0.1', '127.0.0.1']
  ])('is the registrable domain of %s: %s', (host, domain) => {
    expect(outletDomainOf(host)).toBe(domain)
  })
})

describe('a blocked domain', () => {
  it('covers its www form and its subdomains, but not a domain that only ends alike', () => {
    expect(isBlockedDomain('ria.ru', ['ria.ru'])).toBe(true)
    expect(isBlockedDomain('WWW.RIA.RU', ['ria.ru'])).toBe(true)
    expect(isBlockedDomain('sport.ria.ru', ['ria.ru'])).toBe(true)
    expect(isBlockedDomain('aria.ru', ['ria.ru'])).toBe(false)
    expect(isBlockedDomain('ria.ru', [])).toBe(false)
  })
})
