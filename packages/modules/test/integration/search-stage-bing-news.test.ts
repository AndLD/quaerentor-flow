import type { BotConfiguration, Source } from '@quaerentor/contracts'
import { bingNewsSourceOf } from '@quaerentor/contracts'
import { UserKeys } from '../../src/accounts/index.js'
import { PrismaApiKeyRepository } from '../../src/accounts/infrastructure/prisma-api-key-repository.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createLogger } from '../../src/logging/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { Runs } from '../../src/runs/index.js'
import { PrismaRunRepository } from '../../src/runs/infrastructure/prisma-run-repository.js'
import { BotSources } from '../../src/search/application/bot-sources.js'
import { SearchStage } from '../../src/search/application/search-stage.js'
import { HttpSearchers } from '../../src/search/infrastructure/http-searchers.js'
import { createUser } from '../support/accounts/create-user.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { OPEN_TOPIC_GATE } from '../support/open-topic-gate.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { runKeysOf } from '../support/run-keys.js'
import { NO_OUTLETS, stubFeedReader } from '../support/search/no-outlets.js'
import { createOutletFeedStub } from '../support/search/stubs/replay-stub.js'
import { doorOf } from '../support/search/test-door.js'
import { MemoryBotKeys } from '../support/memory-bot-keys.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
/** After the items of the recorded outlet feed (1 December), which a week's window holds. */
const at = new Date('2026-12-02T12:00:00Z')

const secure = (url: string): string => url.replace('http:', 'https:')

/** One item of a feed of Bing News, whose link carries the address of the article as the feed's links do. */
const bingItem = (title: string, article: string, published: string): string =>
  `<item><title>${title}</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;tid=abc&amp;url=${encodeURIComponent(article)}&amp;c=1&amp;mkt=uk-ua</link><description>${title}, ...</description><pubDate>${published}</pubDate><News:Source>Приклад</News:Source></item>`

const BING_FEED = `<?xml version="1.0" encoding="utf-8" ?><rss version="2.0" xmlns:News="https://www.bing.com/news/search"><channel><title>x - BingNews</title>${[
  // The same page as the outlet's own feed gives, by another form of its address
  bingItem(
    'НБУ зберіг облікову ставку',
    'https://news.example.ua/news/2026/12/01/7500001',
    'Tue, 01 Dec 2026 12:30:00 GMT'
  ),
  bingItem('Інша новина про курс', 'https://other.example/news/2026/12/01/curs', 'Tue, 01 Dec 2026 15:00:00 GMT'),
  // The feed brings old items too
  bingItem('Стара новина', 'https://other.example/news/2020/old', 'Mon, 03 Feb 2020 08:00:00 GMT')
].join('')}</channel></rss>`

describe('the search stage with Bing News as a source (28.6)', () => {
  const feeds = createOutletFeedStub()
  const asked: string[] = []
  let database: Database
  let drop: () => Promise<void>

  beforeAll(async () => {
    await feeds.start()
    const test = await createTestDatabase('search_stage_bing')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, at)
  })

  afterAll(async () => {
    await feeds.stop()
    await database.$disconnect()
    await drop()
  })

  /** Runs the stage for a bot that has `sources`, and gives the candidates it recorded. */
  async function candidatesOf(sources: Source[]): Promise<{ link: string; foundBy: readonly string[] }[]> {
    const configuration: BotConfiguration = {
      ...ownerConfiguration,
      lookBackHours: 168,
      sources: { ...ownerConfiguration.sources, sources }
    }
    const queue = new InMemoryJobQueue()
    const clock = { now: () => at }
    const bots = new Bots(
      new PrismaBotRepository(database),
      new BotSchedules(queue),
      clock,
      () => BOT_ID,
      largeLimits()
    )
    await bots.create(ANN, { name: 'News', configuration })
    const runs = new Runs(
      new PrismaRunRepository(database),
      bots,
      queue,
      clock,
      () => '00000000-0000-4000-8000-0000000000c1',
      { pauseAfterFailures: 3 },
      largeLimits(),
      new RecordingNotifier()
    )
    const log = createLogger({ service: 'runner', level: 'silent' })
    const reader = {
      read: (address: string): Promise<string> => {
        asked.push(address)
        return new URL(address).hostname === 'www.bing.com'
          ? Promise.resolve(BING_FEED)
          : stubFeedReader.read(address.replace('https:', 'http:'))
      }
    }
    const stage = new SearchStage(
      runs,
      bots,
      new BotSources(
        runKeysOf(
          new UserKeys(
            new PrismaApiKeyRepository(database),
            new FakeCipher(),
            new RecordingNotifier(),
            new MemoryBotKeys()
          )
        ),
        new HttpSearchers('https://tavily.invalid', doorOf(reader), log),
        NO_OUTLETS,
        log
      ),
      new RecordingNotifier(),
      OPEN_TOPIC_GATE
    )
    const started = await runs.runNow(ANN, BOT_ID)
    const runId = started.ok ? started.value.id : ''
    await stage.handle(runId, false)
    const found = await runs.candidatesOf(runId)
    await database.run.deleteMany()
    await database.bot.deleteMany()
    return found.map(({ link, foundBy }) => ({ link, foundBy }))
  }

  /** Bing News of a bot that searches by every query of the owner's criteria, as the editor saves it. */
  const bing = (): Source => {
    const source = bingNewsSourceOf('uk')
    return source.kind === 'bing-news-rss' ? { ...source, searchesPerRun: 30, maxCandidates: 240 } : source
  }

  const rss = (): Source => ({
    ...(ownerConfiguration.sources.sources[2] as Extract<Source, { kind: 'rss' }>),
    enabled: true,
    feeds: [{ domain: 'news.example.ua', url: `${secure(feeds.url)}/rss/` }]
  })

  it('finds the news of a bot that has Bing News alone: the article’s own address of each, the item that is out of the window left out', async () => {
    asked.length = 0
    const found = await candidatesOf([bing()])

    expect([...new Set(found.map(({ link }) => link))].sort()).toEqual([
      'https://news.example.ua/news/2026/12/01/7500001',
      'https://other.example/news/2026/12/01/curs'
    ])
    expect(found.every(({ foundBy }) => foundBy.join() === 'bing-news')).toBe(true)
    // One request a query, to the feed, in the market of the bot's language
    expect(asked.length).toBeGreaterThan(0)
    expect(new Set(asked.map((address) => new URL(address).searchParams.get('setmkt')))).toEqual(new Set(['uk-UA']))
  })

  it('takes the same article once when the outlet’s own feed gives it too, and says that both found it', async () => {
    const own = await candidatesOf([rss()])
    const alone = await candidatesOf([bing()])
    const found = await candidatesOf([bing(), rss()])

    const same = (candidates: { link: string }[]): { link: string; foundBy: readonly string[] }[] =>
      candidates.filter(({ link }) => link.includes('/news/2026/12/01/7500001')) as {
        link: string
        foundBy: readonly string[]
      }[]
    // A candidate for each query that Bing News finds it for, as when it searches alone, and not one more for the outlet's own feed
    expect(same(found)).toHaveLength(same(alone).length)
    expect(same(own).length).toBeGreaterThan(0)
    // Both sources are named in those that the outlet's feed matches too
    expect(same(found).filter(({ foundBy }) => foundBy.includes('rss:news.example.ua'))).toHaveLength(same(own).length)
    expect(same(found).every(({ foundBy }) => foundBy.includes('bing-news'))).toBe(true)
    // The article that only Bing News finds is there too
    expect(found.some(({ link }) => link === 'https://other.example/news/2026/12/01/curs')).toBe(true)
  })
})
