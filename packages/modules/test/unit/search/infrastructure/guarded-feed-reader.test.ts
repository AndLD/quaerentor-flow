import { GuardedFeedReader } from '../../../../src/search/infrastructure/rss/guarded-feed-reader.js'
import { FakeWeb } from '../../../support/search/fake-web.js'

describe('a feed read through the guarded requests', () => {
  it('gives its text, asked for as a feed', async () => {
    const web = new FakeWeb(new Map([['https://a.example/rss', '<rss>']]))

    expect(await new GuardedFeedReader(web.requests).read('https://a.example/rss')).toBe('<rss>')
    expect(web.accepted).toEqual(['application/rss+xml, application/atom+xml, application/xml, text/xml'])
  })

  it('says why it gave none: a status, or the guard that stopped it', async () => {
    const reader = new GuardedFeedReader(new FakeWeb().requests)

    await expect(reader.read('https://a.example/rss')).rejects.toMatchObject({ reason: 'a.example answered 404' })
    await expect(reader.read('http://a.example/rss')).rejects.toMatchObject({
      reason: 'a guard refused the request: not-https'
    })
  })

  it('leaves any other failure as it is', async () => {
    const failing = new GuardedFeedReader({ fetch: () => Promise.reject(new Error('a fault')) })
    await expect(failing.read('https://a.example/rss')).rejects.toThrow('a fault')
  })
})
