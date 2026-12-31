import { expect, type Page } from '@playwright/test'
import { newBotOf } from '../../src/lib/bots/new-bot'
import type { AccountLanguage } from './account'
import { ADMIN_URL } from './ports'

/**
 * A bot made through the API, as the form makes it; its id. The language of the account stays an argument of the helpers that make a bot, though the bot gets
 * its sources from the server in the language of its user (28.7), so that the specs that call them do not change.
 */
export async function makeBot(page: Page, _language: AccountLanguage, name = 'Energy news'): Promise<string> {
  const response = await page.request.post('/api/bots', { data: newBotOf({ name, topic: 'Energy' }) })
  if (!response.ok()) throw new Error(`The making of a test bot failed: ${String(response.status())}`)
  return ((await response.json()) as { id: string }).id
}

/** The page does not scroll sideways: by the device's width, since a phone's layout grows with what overflows it. */
export const noOverflow = async (page: Page): Promise<void> => {
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0)
}

const put = async (page: Page, path: string, data: object): Promise<void> => {
  const response = await page.request.put(`/api${path}`, { data })
  if (!response.ok()) throw new Error(`The setting of ${path} failed: ${String(response.status())}`)
}

/** A bot with a channel (and a second topic when `secondTopic` names one), searching the stub of Tavily with its user's keys, that the specs' runner takes; and its token. */
export async function makePublishingBot(
  page: Page,
  _language: AccountLanguage,
  topic = 'Energy',
  photo?: string,
  secondTopic?: string
): Promise<{ id: string; token: string }> {
  const made = newBotOf({ name: 'Energy news', topic })
  const { name } = made
  const configuration =
    secondTopic === undefined
      ? made.configuration
      : {
          ...made.configuration,
          topics: [...made.configuration.topics, { id: 'second', name: secondTopic, parts: [], fixedItems: [] }],
          include: [...made.configuration.include, { topicId: 'second', words: [secondTopic], queries: [secondTopic] }]
        }
  const plain = { text: '{name}', style: 'plain' }
  const destination = {
    id: 'main',
    network: 'telegram',
    channel: '@energy_channel',
    template: {
      header: { text: 'News of {date}', style: 'bold' },
      topic: { text: '{icon} {name}', style: 'bold' },
      topicPart: plain,
      item: { text: '{emoji} {title} · {source}', style: 'plain', linked: 'source' },
      footer: [{ text: '#first', style: 'plain' }],
      ...(photo !== undefined && { media: { kind: 'photo', url: photo } })
    }
  }
  const tavily = {
    id: 'tavily',
    kind: 'tavily',
    enabled: true,
    maxCandidates: 30,
    searchesPerRun: secondTopic === undefined ? 1 : 2,
    domains: []
  }
  const response = await page.request.post('/api/bots', {
    data: {
      name,
      configuration: {
        ...configuration,
        sources: { ...configuration.sources, sources: [tavily] },
        destinations: [destination]
      }
    }
  })
  if (!response.ok()) throw new Error(`The making of a test bot failed: ${String(response.status())}`)
  const { id } = (await response.json()) as { id: string }
  // A token and keys of this bot alone, for the stubs of this run
  const token = `${String(Math.floor(Math.random() * 1e9) + 1e9)}:${'s'.repeat(35)}`
  await put(page, '/account/keys/tavily', { key: 'stub-key-of-the-search' })
  await put(page, '/account/keys/gemini', { key: 'stub-key-of-the-model' })
  await put(page, `/bots/${id}/destinations/main/token`, { token })
  const moved = await page.request.post(`${ADMIN_URL}/?runBot=${id}`)
  if (!moved.ok()) throw new Error(`The move of a test bot failed: ${String(moved.status())}`)
  return { id, token }
}

/** Moves a bot into the group of the specs' runner and gives it the source that the runner's stub answers (the bot of a test run from a sentence). */
export async function readyForTheRunner(page: Page, id: string): Promise<void> {
  const { version, configuration } = (await (await page.request.get(`/api/bots/${id}`)).json()) as {
    version: number
    configuration: { sources: object }
  }
  const tavily = { id: 'tavily', kind: 'tavily', enabled: false, maxCandidates: 30, searchesPerRun: 1, domains: [] }
  const saved = await page.request.put(`/api/bots/${id}`, {
    data: { version, configuration: { ...configuration, sources: { ...configuration.sources, sources: [tavily] } } }
  })
  if (!saved.ok()) throw new Error(`The change of a test bot failed: ${String(saved.status())}`)
  const moved = await page.request.post(`${ADMIN_URL}/?runBot=${id}`)
  if (!moved.ok()) throw new Error(`The move of a test bot failed: ${String(moved.status())}`)
}

/** Gives a bot a second source that always fails, and a fixed item whose data request fails. */
export async function withFailures(page: Page, botId: string): Promise<void> {
  const account = (await (await page.request.get('/api/account')).json()) as { email: string }
  // The Free plan has no fixed item
  const raised = await page.request.post(`${ADMIN_URL}/?allowItemOf=${encodeURIComponent(account.email)}`)
  if (!raised.ok()) throw new Error(`The raising of a limit failed: ${String(raised.status())}`)
  const bot = (await (await page.request.get(`/api/bots/${botId}`)).json()) as {
    version: number
    configuration: { sources: { sources: object[] }; topics: object[] }
  }
  const { sources, topics } = bot.configuration
  const broken = {
    id: 'broken',
    kind: 'tavily',
    enabled: true,
    maxCandidates: 30,
    searchesPerRun: 1,
    domains: ['outage.example']
  }
  const rate = {
    kind: 'api',
    id: 'rate',
    position: 1,
    emoji: '💵',
    text: 'Курс: {rate}',
    subject: ['курс'],
    link: 'https://rates.invalid/',
    label: 'Курс',
    requests: [{ id: 'main', method: 'GET', url: 'https://rates.invalid/today' }],
    fields: [{ name: 'rate', request: 'main', path: '$.rate', type: 'number', min: 1, max: 100, decimals: 2 }]
  }
  const configuration = {
    ...bot.configuration,
    sources: { ...bot.configuration.sources, sources: [...sources.sources, broken] },
    topics: topics.map((topic, index) => (index === 0 ? { ...topic, fixedItems: [rate] } : topic))
  }
  const saved = await page.request.put(`/api/bots/${botId}`, { data: { version: bot.version, configuration } })
  if (!saved.ok()) throw new Error(`The change of a test bot failed: ${String(saved.status())} ${await saved.text()}`)
}

/** A run of a bot that failed, with what its search said. */
export async function failedRun(page: Page, botId: string, reason: string): Promise<void> {
  const made = await page.request.post(`${ADMIN_URL}/?failRun=${botId}&reason=${encodeURIComponent(reason)}`)
  if (!made.ok()) throw new Error(`The making of a failed run failed: ${String(made.status())}`)
}

/** A job of the specs' runner group that fails for good, in its search queue or in the stage's. */
export async function deadJob(page: Page, id: string, stage = 'search'): Promise<void> {
  const sent = await page.request.post(`${ADMIN_URL}/?deadJob=${id}&stage=${stage}`)
  if (!sent.ok()) throw new Error(`The sending of a broken job failed: ${String(sent.status())}`)
}

export const sentBy = async (page: Page, token: string): Promise<string[]> =>
  (await (await page.request.get(`${ADMIN_URL}/?sentBy=${encodeURIComponent(token)}`)).json()) as string[]

export const deletedBy = async (page: Page, token: string): Promise<number[]> =>
  (await (await page.request.get(`${ADMIN_URL}/?deletedBy=${encodeURIComponent(token)}`)).json()) as number[]

/** The rules a post waits for review under (task 24.4): the contract's `reviewRules`. */
export interface ReviewRulesBody {
  waitHours: number
  noExpiry: boolean
  atEnd: 'drop' | 'publish'
  freeItems: boolean
}

/** Switches the review before publishing of a bot on, as its user does on the schedule page, with the rules of the wait when given. */
export async function askForReview(page: Page, botId: string, reviewRules?: ReviewRulesBody): Promise<void> {
  const bot = (await (await page.request.get(`/api/bots/${botId}`)).json()) as {
    version: number
    configuration: object
  }
  await put(page, `/bots/${botId}`, {
    version: bot.version,
    configuration: { ...bot.configuration, reviewBeforePublishing: true, ...(reviewRules && { reviewRules }) }
  })
}

/** The id of the newest run of a bot. */
export async function newestRun(page: Page, botId: string): Promise<{ id: string; state: string }> {
  const { runs } = (await (await page.request.get(`/api/bots/${botId}/runs`)).json()) as {
    runs: { id: string; state: string }[]
  }
  const [newest] = runs
  if (newest === undefined) throw new Error('The bot has no run')
  return newest
}

/** Gives a post that waits for review the 24 hours that it has been waiting for, and lets the runners end its waiting. */
export async function lapseReview(page: Page, runId: string): Promise<void> {
  const lapsed = await page.request.post(`${ADMIN_URL}/?lapseReview=${runId}`)
  if (!lapsed.ok()) throw new Error(`The lapse of a review failed: ${String(lapsed.status())}`)
}

/** What a bot shows in the bots library (task 25.3): its tags and language, which are settings, and the description of its public profile. */
export interface LibraryEntry {
  readonly tags?: readonly string[]
  readonly language?: AccountLanguage
  readonly description?: string
}

/** Switches a bot of the signed-in page's user into the bots library, anonymously (no name is needed for it), with the tags, language and description given. */
export async function publishInLibrary(page: Page, botId: string, entry: LibraryEntry = {}): Promise<void> {
  const bot = (await (await page.request.get(`/api/bots/${botId}`)).json()) as {
    version: number
    configuration: object
  }
  const saved = await page.request.put(`/api/bots/${botId}`, {
    data: {
      version: bot.version,
      configuration: {
        ...bot.configuration,
        tags: entry.tags ?? [],
        ...(entry.language !== undefined && { language: entry.language })
      }
    }
  })
  if (!saved.ok()) throw new Error(`The change of a test bot failed: ${String(saved.status())} ${await saved.text()}`)
  const published = await page.request.put(`/api/bots/${botId}/profile`, {
    data: { published: true, anonymous: true, description: entry.description ?? '' }
  })
  if (!published.ok()) throw new Error(`The publishing of a test bot failed: ${String(published.status())}`)
}

/**
 * Gives a bot two live Telegram channels (I-243): `news` by a public name and `club`, a private one. They are the only ones, and no token is needed to
 * show them: the page of the library offers a channel by its address and its mode.
 */
export async function withLiveChannels(page: Page, botId: string): Promise<void> {
  const bot = (await (await page.request.get(`/api/bots/${botId}`)).json()) as {
    version: number
    configuration: object
  }
  const template = {
    header: { text: 'News of {date}', style: 'bold' },
    topic: { text: '{icon} {name}', style: 'bold' },
    topicPart: { text: '{name}', style: 'plain' },
    item: { text: '{emoji} {title} · {source}', style: 'plain', linked: 'source' },
    footer: [{ text: '#first', style: 'plain' }]
  }
  const destination = (id: string, channel: string): object => ({
    id,
    network: 'telegram',
    channel,
    mode: 'live',
    template
  })
  const saved = await page.request.put(`/api/bots/${botId}`, {
    data: {
      version: bot.version,
      configuration: {
        ...bot.configuration,
        destinations: [destination('news', '@energy_news_channel'), destination('club', '-1007654321098')]
      }
    }
  })
  if (!saved.ok()) {
    throw new Error(`The giving of channels to a test bot failed: ${String(saved.status())} ${await saved.text()}`)
  }
}
