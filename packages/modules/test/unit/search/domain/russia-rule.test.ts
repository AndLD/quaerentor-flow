import { mergeFoundItems } from '../../../../src/search/domain/merge-found-items.js'
import { RussiaRule } from '../../../../src/search/domain/russia-rule.js'
import type { FoundItems } from '@quaerentor/kernel'

const found = (link: string, finder?: string): FoundItems => ({
  title: link,
  link,
  source: new URL(link).hostname,
  summary: link,
  publishedAt: new Date('2026-12-01T09:00:00Z'),
  ...(finder !== undefined && { finder })
})

const answers = [
  {
    sourceId: 'google',
    found: [
      found('https://www.lenta.ru/news/1'),
      found('https://eadaily.com/en/news/2'),
      found('https://pravda.com.ua/news/3'),
      found('https://blocked.example/4')
    ]
  },
  { sourceId: 'tavily', found: [found('https://lenta.ru/news/1/?utm_source=rss'), found('https://rt.com/5')] }
]
const linksOf = (rule: RussiaRule, blocked: string[] = []): string[] =>
  mergeFoundItems(answers, blocked, rule).map(({ link }) => link)

describe('the option to leave out media from Russia', () => {
  it('leaves nothing out while it is off, and keeps every item', () => {
    expect(linksOf(RussiaRule.off())).toHaveLength(5)
    expect(linksOf(new RussiaRule(false, ['lenta.ru']))).toHaveLength(5)
  })

  it('leaves out the addresses of Russia by their ending and by the list, and counts each link once', () => {
    const rule = new RussiaRule(true)

    expect(linksOf(rule)).toEqual(['https://pravda.com.ua/news/3', 'https://blocked.example/4'])
    // lenta.ru twice under one link, eadaily.com and rt.com
    expect(rule.leftOut).toBe(3)
  })

  it('reads what the user added by hand: a site of theirs, and a feed of theirs by its finder', () => {
    const bySite = new RussiaRule(true, ['www.lenta.ru'])
    expect(linksOf(bySite)).toEqual([
      'https://www.lenta.ru/news/1',
      'https://pravda.com.ua/news/3',
      'https://blocked.example/4'
    ])
    expect(bySite.leftOut).toBe(2)

    const byFeed = new RussiaRule(true, [], ['rss:rt.com'])
    const fed = mergeFoundItems(
      [{ sourceId: 'rss', found: [found('https://rt.com/a/1', 'rss:rt.com'), found('https://rt.com/a/2')] }],
      [],
      byFeed
    )
    expect(fed.map(({ link }) => link)).toEqual(['https://rt.com/a/1'])
    expect(byFeed.leftOut).toBe(1)
  })

  it("puts the user's own block before it: a site blocked by hand goes though a feed of theirs found it, and is not counted", () => {
    const rule = new RussiaRule(true, ['lenta.ru'])

    expect(linksOf(rule, ['lenta.ru', '.su', 'blocked.example'])).toEqual(
      ['https://eadaily.com/en/news/2', 'https://pravda.com.ua/news/3'].slice(1)
    )
    expect(rule.leftOut).toBe(2)
  })

  it('is told where an address belongs and for a whole ending blocked by hand, whatever the option says', () => {
    const rule = RussiaRule.off()
    expect(linksOf(rule, ['.ru'])).toEqual([
      'https://eadaily.com/en/news/2',
      'https://pravda.com.ua/news/3',
      'https://blocked.example/4',
      'https://rt.com/5'
    ])
    expect(rule.leftOut).toBe(0)
  })
})
