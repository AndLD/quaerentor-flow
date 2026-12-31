import { FEED_SOURCE_CANDIDATES, freeFeedSourceId } from '../../src/index.js'

describe('the source of feeds that a bot has or is given', () => {
  it('names a source of feeds that no source of the bot has: rss, then rss-2 and on', () => {
    expect(freeFeedSourceId([])).toBe('rss')
    expect(freeFeedSourceId(['google-news', 'bing-news'])).toBe('rss')
    expect(freeFeedSourceId(['rss'])).toBe('rss-2')
    expect(freeFeedSourceId(new Set(['rss', 'rss-2', 'rss-3']))).toBe('rss-4')
    expect(freeFeedSourceId(['rss', 'rss-3'])).toBe('rss-2')
  })

  it('gives a new source of feeds the numbers of the first run of a source', () => {
    expect(FEED_SOURCE_CANDIDATES).toBe(30)
  })
})
