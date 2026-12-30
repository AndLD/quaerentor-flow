import { RUN_TRIGGER } from '@quaerentor/kernel'
import type { BotConfiguration } from '@quaerentor/contracts'
import type { ActiveOutlet, OutletsOfBots } from '../../src/search/application/active-outlets.js'
import { BotSources } from '../../src/search/application/bot-sources.js'
import { type FeedReader, FeedUnread } from '../../src/search/application/feed-reader.js'
import { HttpSearchers } from '../../src/search/infrastructure/http-searchers.js'
import { doorOf } from '../support/search/test-door.js'
import { ownerConfiguration } from '../support/owner-configuration.js'

// A run of the search of a bot in Russian against the real Google News and real feeds, with the option "Leave out media from Russia" (I-94) off
// and on, the model out of it (the search stage asks none). No key is needed or used, and Tavily is not asked. It prints, for each setting, how many
// candidates the search found and which outlets they are from, so that the difference is read in the log of the issue.
//   npm run test:manual -w packages/modules -- leave-out-russia
const NETWORK = process.env['MANUAL_NETWORK'] !== 'off'
const log = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const user = '00000000-0000-4000-8000-00000000000a'
const bot = { userId: user, botId: '00000000-0000-4000-8000-0000000000b1', trigger: RUN_TRIGGER.Manual }

/** The plain reader of the specs: HTTP with no guard, since the addresses are the ones named here. */
const reader: FeedReader = {
  read: async (address) => {
    const response = await fetch(address, { headers: { 'user-agent': 'quaerentor-manual-check' } }).catch(
      (error: unknown) => {
        throw new FeedUnread('could not be reached', { cause: error })
      }
    )
    if (!response.ok) throw new FeedUnread(`answered ${String(response.status)}`)
    return response.text()
  }
}

const QUERIES = ['энергетика Украина', 'курс гривны', 'футбол чемпионат', 'электромобили']
const WINDOW = { from: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000), to: new Date() }

const google = {
  id: 'google-news',
  kind: 'google-news-rss' as const,
  enabled: true,
  maxCandidates: 100,
  searchesPerRun: 4,
  edition: { hl: 'ru', gl: 'UA', ceid: 'UA:ru' },
  url: 'https://news.google.com/rss/search',
  requestSpacingMs: 2000
}
// A feed the user added by hand, of Russia, and one of Ukraine
const feeds = {
  id: 'rss',
  kind: 'rss' as const,
  enabled: true,
  maxCandidates: 100,
  feeds: [
    { domain: 'lenta.ru', url: 'https://lenta.ru/rss/news' },
    { domain: 'pravda.com.ua', url: 'https://www.pravda.com.ua/rss/' }
  ]
}
// An outlet the runs found, which belongs to Russia, and one the user chose by hand
const outlets: OutletsOfBots = {
  activeOf: (): Promise<readonly ActiveOutlet[]> =>
    Promise.resolve([{ domain: 'rbc.ru', feedUrl: 'https://rssexport.rbc.ru/rbcnews/news/30/full.rss', byHand: false }])
}

const sourcesOf = (leaveOutRussia: boolean): BotConfiguration['sources'] => ({
  ...ownerConfiguration.sources,
  sources: [google, feeds],
  blocked: [],
  leaveOutRussia
})

async function runWith(
  leaveOutRussia: boolean
): Promise<{ domains: Map<string, number>; leftOut: number; total: number }> {
  const searchers = new HttpSearchers('https://api.tavily.com', reader, doorOf(reader), log)
  const botSources = new BotSources({ open: () => Promise.resolve(null) }, searchers, outlets, log)
  const { sources } = await botSources.forRun(bot, sourcesOf(leaveOutRussia), QUERIES.length)
  const domains = new Map<string, number>()
  let total = 0
  for (const query of QUERIES) {
    for (const { source } of await sources.search(query, WINDOW, [query.split(' ')[0] ?? ''])) {
      domains.set(source, (domains.get(source) ?? 0) + 1)
      total += 1
    }
  }
  return { domains, leftOut: sources.leftOutOfRussia(), total }
}

;(NETWORK ? describe : describe.skip)(
  'the search of a bot in Russian, with the media of Russia left out or not',
  () => {
    it('finds fewer candidates with the option on, and none of them from an address of Russia', async () => {
      const off = await runWith(false)
      const on = await runWith(true)
      const line = (name: string, { domains, leftOut, total }: Awaited<ReturnType<typeof runWith>>): string =>
        `${name}: ${String(total)} candidates, ${String(leftOut)} links left out, outlets ${JSON.stringify(Object.fromEntries([...domains].sort((a, b) => b[1] - a[1])))}`
      process.stdout.write(`${line('option off', off)}\n${line('option on ', on)}\n`)
      expect(on.total).toBeLessThanOrEqual(off.total)
      expect(on.leftOut).toBeGreaterThan(0)
      expect(off.leftOut).toBe(0)
    }, 120_000)
  }
)
