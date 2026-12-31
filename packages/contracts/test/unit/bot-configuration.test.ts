import { readFileSync } from 'node:fs'
import {
  addDestinationSchema,
  apiKeySchema,
  insecureFeedsOf,
  API_ROUTES,
  destinationTokenSchema,
  botConfigurationSchema,
  buildOpenApiDocument,
  createBotSchema,
  fixedItemSchema,
  DIGEST_CHANNEL,
  isTimeZone,
  liveDestinations,
  NETWORK,
  newBotConfigurationSchema,
  postTemplateSchema,
  maintenanceQueue,
  runsQueue,
  stageQueue,
  updateBotSchema,
  secretNamesOfRequest,
  secretUsesOf,
  setPreviewLanguages,
  saveDraftSchema
} from '../../src/index.js'
import { domain } from '../../src/bots/schema-parts.js'
import { botSourcesSchema } from '../../src/bots/sources-schema.js'

/** The owner's files and settings of 0.1.0 as one bot's configuration. */
const owner = JSON.parse(
  readFileSync(new URL('../fixtures/owner-configuration.json', import.meta.url), 'utf8')
) as Record<string, unknown>

type Json = Record<string, unknown>
const clone = <Value>(value: Value): Value => structuredClone(value)
const without = (value: Json, ...keys: string[]): Json =>
  Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)))

/** The messages of a failed parse, each with its path, or nothing when it passed. */
function problemsOf(result: {
  success: boolean
  error?: { issues: { path: PropertyKey[]; message: string }[] }
}): string[] {
  return (result.error?.issues ?? []).map((issue) => `${issue.path.map(String).join('.')}: ${issue.message}`)
}

const configurationWith = (change: (configuration: Json) => void): string[] => {
  const configuration = clone(owner)
  change(configuration)
  return problemsOf(botConfigurationSchema.safeParse(configuration))
}

const topics = (configuration: Json): Json[] => configuration['topics'] as Json[]
const include = (configuration: Json): Json[] => configuration['include'] as Json[]
const destinations = (configuration: Json): Json[] => configuration['destinations'] as Json[]
const template = (): Json => clone((destinations(owner)[0] as Json)['template'] as Json)

const apiItem = (): Json => clone(((topics(owner)[0] as Json)['fixedItems'] as Json[])[0] as Json)

const searchItem = (): Json => ({
  kind: 'search',
  id: 'fuel',
  text: 'Fuel {price}',
  subject: ['fuel'],
  query: 'fuel price',
  description: 'the price of fuel',
  sources: ['tavily'],
  fields: [{ name: 'price', type: 'number', description: 'the price', min: 1, max: 100 }]
})

describe("a bot's configuration", () => {
  it("takes the owner's files and settings of 0.1.0 as they are", () => {
    expect(problemsOf(botConfigurationSchema.safeParse(owner))).toEqual([])
  })

  it('refuses a topic with more than five queries, a query too long and a misspelt field', () => {
    expect(
      configurationWith((configuration) => {
        ;(include(configuration)[0] as Json)['queries'] = ['a', 'b', 'c', 'd', 'e', 'f']
      })
    ).toEqual(['include.0.queries: must hold at most 5 queries'])
    expect(
      configurationWith((configuration) => {
        ;(include(configuration)[0] as Json)['queries'] = ['a'.repeat(401)]
      })
    ).toEqual(['include.0.queries.0: must be at most 400 characters'])
    expect(
      configurationWith((configuration) => {
        configuration['scope'] = 'old name'
      })
    ).toEqual([': Unrecognized key: "scope"'])
  })

  it('refuses criteria that do not match the topics, and topics or fixed items named twice', () => {
    expect(
      configurationWith((configuration) => {
        include(configuration).push(
          { ...(include(configuration)[0] as Json) },
          { topicId: 'ghost', words: ['a'], queries: ['a'] }
        )
        include(configuration).splice(1, 1)
      })
    ).toEqual([
      'include.8: the topic "economy" has its words more than once',
      'include.9: "ghost" is not a topic of the bot',
      'include: the topic "armed-forces" has no words to include'
    ])
    expect(
      configurationWith((configuration) => {
        ;(topics(configuration)[1] as Json)['id'] = 'economy'
        ;(topics(configuration)[1] as Json)['fixedItems'] = [apiItem()]
      })
    ).toEqual([
      'topics.1.id: repeats the id "economy"',
      'include.1: "armed-forces" is not a topic of the bot',
      'topics.1.fixedItems.0.id: repeats the fixed item "nbu-rates"'
    ])
  })

  it('refuses a topic in parts with fixed items, and parts named twice', () => {
    expect(
      configurationWith((configuration) => {
        const local = topics(configuration)[7] as Json
        local['fixedItems'] = [searchItem()]
        ;(local['parts'] as Json[])[1] = { ...((local['parts'] as Json[])[0] as Json) }
      })
    ).toEqual([
      'topics.7.parts.1.id: repeats the id "cities"',
      'topics.7.fixedItems: a topic shown in parts has no fixed items',
      'include.8: "local/systemic" is not a topic of the bot'
    ])
  })

  it("refuses a search item whose sources are not the bot's", () => {
    expect(
      configurationWith((configuration) => {
        ;(topics(configuration)[1] as Json)['fixedItems'] = [{ ...searchItem(), sources: ['tavily', 'nowhere'] }]
      })
    ).toEqual(['topics.1.fixedItems.0.sources.1: names "nowhere", which is not a source of the bot'])
  })

  it('keeps the scheduled runs two hours apart, across midnight too, and refuses a time named twice', () => {
    const scheduled = (times: string[]): string[] =>
      configurationWith((configuration) => {
        configuration['schedule'] = { times }
      })
    expect(scheduled(['07:00'])).toEqual([])
    expect(scheduled(['07:00', '09:00', '23:00'])).toEqual([])
    expect(scheduled(['07:00', '08:59'])).toEqual(['schedule.times: must be at least 2 hours apart'])
    expect(scheduled(['23:30', '00:30'])).toEqual(['schedule.times: must be at least 2 hours apart'])
    expect(scheduled(['07:00', '07:00'])).toEqual(['schedule.times.1: repeats the time "07:00"'])
    expect(scheduled(['7:00'])).toEqual(['schedule.times.0: must be a time of day HH:MM'])
    expect(scheduled([])).toEqual(['schedule.times: must hold at least one time'])
  })

  it('knows a time zone by its name', () => {
    expect(isTimeZone('Europe/Kyiv')).toBe(true)
    expect(isTimeZone('Mars/Olympus')).toBe(false)
    expect(isTimeZone('')).toBe(false)
    expect(
      configurationWith((configuration) => {
        configuration['timeZone'] = 'Mars/Olympus'
      })
    ).toEqual(['timeZone: must be a time zone such as Europe/Kyiv'])
  })

  it('tells its destinations apart, and takes a channel by its username or id', () => {
    expect(
      configurationWith((configuration) => {
        destinations(configuration).push({ ...(destinations(configuration)[0] as Json) })
      })
    ).toEqual([
      'destinations.1.id: repeats the id "main"',
      'destinations.1.channel: repeats the channel "telegram:@owner_channel"'
    ])
    expect(
      configurationWith((configuration) => {
        ;(destinations(configuration)[0] as Json)['channel'] = '-1001234567890'
      })
    ).toEqual([])
    expect(
      configurationWith((configuration) => {
        ;(destinations(configuration)[0] as Json)['channel'] = 'https://t.me/x'
      })
    ).toEqual([
      'destinations.0.channel: must be a channel @username or its id, such as -1001234567890; a topic of a group after a slash, such as -1001234567890/42'
    ])
  })

  it('takes the digest by its marker, once, beside a channel, and refuses a channel by it', () => {
    const digest = (channel: string): Json => ({ ...template2(), id: 'digest', network: NETWORK.Digest, channel })
    const template2 = (): Json => clone(destinations(owner)[0] as Json)
    expect(
      configurationWith((configuration) => {
        destinations(configuration).push(digest(DIGEST_CHANNEL))
      })
    ).toEqual([])
    expect(
      configurationWith((configuration) => {
        destinations(configuration).push(digest(DIGEST_CHANNEL), { ...digest(DIGEST_CHANNEL), id: 'again' })
      })
    ).toEqual([`destinations.2.channel: repeats the channel "${NETWORK.Digest}:${DIGEST_CHANNEL}"`])
    expect(
      configurationWith((configuration) => {
        destinations(configuration).push(digest('@owner_channel'))
      })
    ).toEqual([`destinations.1.channel: must be "${DIGEST_CHANNEL}" for the digest`])
    expect(
      configurationWith((configuration) => {
        ;(destinations(configuration)[0] as Json)['channel'] = DIGEST_CHANNEL
      })
    ).toHaveLength(1)
  })

  it('takes a channel with a token, and refuses the digest, which has none', () => {
    const channel = clone(destinations(owner)[0] as Json)
    const body = (destination: Json): unknown => ({ version: 1, token: `123456789:${'A'.repeat(35)}`, destination })

    expect(addDestinationSchema.safeParse(body(channel)).success).toBe(true)
    expect(
      addDestinationSchema.safeParse(body({ ...channel, network: NETWORK.Digest, channel: DIGEST_CHANNEL })).success
    ).toBe(false)
  })

  it('takes a destination stored with no mode as live, and only live, test and off as modes', () => {
    const modes = (configuration: Json): unknown[] =>
      (botConfigurationSchema.parse(configuration)['destinations'] as { mode: string }[]).map(({ mode }) => mode)
    const stored = clone(owner)
    expect(modes(stored)).toEqual(['live'])
    for (const mode of ['live', 'test', 'off']) {
      ;(destinations(stored)[0] as Json)['mode'] = mode
      expect(modes(stored)).toEqual([mode])
    }
    expect(
      configurationWith((configuration) => {
        ;(destinations(configuration)[0] as Json)['mode'] = 'paused'
      })
    ).toHaveLength(1)
    expect(liveDestinations(botConfigurationSchema.parse(stored).destinations)).toEqual([])
  })

  it("leaves a new bot's language and time zone to its user", () => {
    const rest = without(owner, 'language', 'timeZone')
    expect(newBotConfigurationSchema.safeParse(rest).success).toBe(true)
    expect(botConfigurationSchema.safeParse(rest).success).toBe(false)
    expect(createBotSchema.safeParse({ name: 'News', configuration: rest }).success).toBe(true)
  })

  it('saves only over a version it names', () => {
    expect(problemsOf(updateBotSchema.safeParse({ name: 'News', configuration: owner }))).toEqual([
      'version: Invalid input: expected number, received undefined'
    ])
    expect(updateBotSchema.safeParse({ name: ' ', version: 1, configuration: owner }).success).toBe(false)
    expect(updateBotSchema.safeParse({ name: 'News', version: 1, configuration: owner }).success).toBe(true)
    expect(updateBotSchema.safeParse({ version: 1, configuration: owner }).success).toBe(true)
  })

  it('takes a whole ending among the blocked sites, and keeps the media of Russia in unless asked (I-94)', () => {
    const sources = { sources: [] }

    expect(botSourcesSchema.parse({ ...sources, blocked: ['spam.example', '.ru', '.xn--p1ai'] }).blocked).toEqual([
      'spam.example',
      '.ru',
      '.xn--p1ai'
    ])
    for (const wrong of ['ru', '.', '.r', '.RU', '.ru.com', '.1', 'http://.ru', '. ru'])
      expect(botSourcesSchema.safeParse({ ...sources, blocked: [wrong] }).success).toBe(false)
    // A bot stored before the option reads it as off
    expect(botSourcesSchema.parse(sources).leaveOutRussia).toBe(false)
    expect(botSourcesSchema.parse({ ...sources, leaveOutRussia: true }).leaveOutRussia).toBe(true)
  })

  it('takes a post of up to 300 items, and no more (I-119)', () => {
    expect(botConfigurationSchema.parse({ ...owner, itemLimit: 300 }).itemLimit).toBe(300)
    expect(botConfigurationSchema.safeParse({ ...owner, itemLimit: 301 }).success).toBe(false)
  })
})

describe('the limit of a topic (I-189)', () => {
  const withLimit = (itemLimit: unknown): Record<string, unknown> => ({
    ...owner,
    topics: (owner['topics'] as Record<string, unknown>[]).map((topic, index) =>
      index === 0 ? { ...topic, itemLimit } : topic
    )
  })
  const topicsOf = (configuration: unknown): { itemLimit?: number }[] =>
    (configuration as { topics: { itemLimit?: number }[] }).topics

  it('is absent unless its user set one: a topic with none stores no field for it', () => {
    const parsed = botConfigurationSchema.parse(owner)

    expect(topicsOf(parsed).map((topic) => 'itemLimit' in topic)).toEqual(topicsOf(parsed).map(() => false))
    expect(JSON.stringify(parsed)).not.toContain('itemLimit":undefined')
  })

  it('takes a whole number from 1 to 300, and no other', () => {
    expect(topicsOf(botConfigurationSchema.parse(withLimit(1)))[0]?.itemLimit).toBe(1)
    expect(topicsOf(botConfigurationSchema.parse(withLimit(300)))[0]?.itemLimit).toBe(300)
    for (const wrong of [0, -1, 1.5, 301, '5', null, Number.NaN])
      expect(botConfigurationSchema.safeParse(withLimit(wrong)).success).toBe(false)
  })
})

describe('the template of a destination', () => {
  const templateWith = (change: (value: Json) => void): string[] => {
    const value = template()
    change(value)
    return problemsOf(postTemplateSchema.safeParse(value))
  }

  it('takes a template of only the lines it needs', () => {
    const least = without(template(), 'subheader', 'summary', 'topicNote', 'footer', 'media')
    expect(problemsOf(postTemplateSchema.safeParse(least))).toEqual([])
  })

  it('refuses a placeholder a line does not allow, and a link to a placeholder the item lacks', () => {
    expect(
      templateWith((value) => {
        value['summary'] = { text: 'Summary {date}', style: 'bold' }
        value['topic'] = { text: '{title}', style: 'bold' }
        value['item'] = { text: '{title}', style: 'plain', linked: 'source' }
      })
    ).toEqual([
      'summary.text: has the placeholder {date}; this line allows no placeholder',
      'topic.text: has the placeholder {title}; this line allows {icon}, {name}',
      "item.linked: links {source}, which the item's text does not hold"
    ])
  })

  it('asks a generated line for its prompt and its fallback, and allows one such line', () => {
    const prompted = { text: '{generated}', style: 'italic', prompt: 'Wish a good {partOfDay}', fallback: 'Hello' }
    expect(templateWith((value) => (value['footer'] = [prompted]))).toEqual([])
    expect(
      templateWith((value) => {
        value['footer'] = [
          { text: '{generated}', style: 'plain' },
          { text: 'Plain', style: 'plain', prompt: 'Say {title}' },
          prompted,
          prompted
        ]
      })
    ).toEqual([
      "footer.0.prompt: is needed by the {generated} of the line's text",
      'footer.1.text: must hold {generated}, as the line has a prompt',
      'footer.1.fallback: is needed by a line that has a prompt',
      'footer.1.prompt: has the placeholder {title}; a prompt allows {date}, {weekday}, {time}, {partOfDay}',
      'footer.2.prompt: a template has at most one line with a prompt',
      'footer.3.prompt: a template has at most one line with a prompt'
    ])
  })
})

describe('a fixed item', () => {
  const itemProblems = (item: Json): string[] => problemsOf(fixedItemSchema.safeParse(item))

  it("takes the owner's item of an API and an item of a search", () => {
    expect(itemProblems(apiItem())).toEqual([])
    expect(itemProblems(searchItem())).toEqual([])
  })

  it('refuses an address that is not HTTPS and a variable that is not a date', () => {
    expect(itemProblems({ ...apiItem(), link: 'http://example.com/{date:yyyy}' })).toEqual([
      'link: must be an HTTPS address'
    ])
    expect(itemProblems({ ...apiItem(), link: 'https://example.com/{date:hh}' })).toEqual([
      'link: has {date:hh}; a variable is {date:<format>} of yyyy, yy, MM and dd'
    ])
    expect(itemProblems({ ...apiItem(), link: 'https://example.com/{when}' })).toEqual([
      'link: has {when}; a variable is {date:<format>} of yyyy, yy, MM and dd'
    ])
    expect(itemProblems({ ...apiItem(), link: 'not an address' })).toEqual(['link: must be an HTTPS address'])
  })

  it('refuses fields that do not match its text and its requests', () => {
    const request = { id: 'main', url: 'https://example.com/{date:yyyyMMdd}' }
    const item = {
      ...apiItem(),
      text: 'Rate {rate} {other}',
      requests: [request, { ...request }, { ...request, id: 'second' }],
      fields: [
        { name: 'rate', type: 'number', path: '$[0]["rate"]', min: 5, max: 1 },
        { name: 'rate', type: 'text', path: "$.x['y']", request: 'third' },
        { name: 'when', type: 'date', path: '$', request: 'second' }
      ]
    }
    expect(itemProblems(item)).toEqual([
      'requests.1.id: repeats the id "main"',
      'fields.0.request: must name one of the requests, since there are several',
      'fields.1.request: names "third", which is not a request of the item',
      'fields.1.name: repeats the field "rate"',
      'fields.0.min: must not be above max',
      'fields.2.name: is not {when} of the text',
      'text: has {other}, which is not a field of the item'
    ])
    expect(
      itemProblems({
        ...item,
        text: '{when}',
        requests: [request],
        fields: [{ name: 'when', type: 'date', path: 'rate', format: 'hh' }]
      })
    ).toEqual([
      'fields.0.path: must be a JSON path such as $[0].rate or $.data.value',
      'fields.0.format: must hold yyyy, yy, MM or dd'
    ])
  })

  it("takes a request's headers, plain and secret, and a field read by a selector, and refuses what a request may not set", () => {
    const request = {
      id: 'main',
      url: 'https://example.com/',
      headers: { Accept: 'text/html', 'X-Key': '{secret:API_KEY}' }
    }
    const field = { name: 'rate', type: 'text' }
    const item = { ...apiItem(), text: '{rate}', requests: [request], fields: [{ ...field, selector: 'b.price' }] }
    expect(itemProblems(item)).toEqual([])
    expect(
      itemProblems({
        ...item,
        requests: [{ ...request, headers: { Host: 'a', 'X-Key': 'b', 'x-key': 'd', 'a b': 'c' } }]
      })
    ).toEqual([
      'requests.0.headers.Host: is a header the service sets itself',
      'requests.0.headers.a b: must be a header name of letters, digits and -',
      'requests.0.headers: repeats the header "x-key"'
    ])
    expect(itemProblems({ ...item, requests: [{ ...request, headers: { 'X-Bad': 'one\ntwo' } }] })).toEqual([
      'requests.0.headers.X-Bad: must be one line'
    ])
    expect(
      itemProblems({
        ...item,
        text: '{rate} {other}',
        fields: [field, { ...field, name: 'other', path: '$', selector: 'b' }]
      })
    ).toEqual([
      'fields.0.path: must have either a JSON path or a selector of a page',
      'fields.1.path: must have either a JSON path or a selector of a page'
    ])
  })

  it('takes {secret:NAME} in the address, the query, a header and the body of a request, and nowhere else (I-196)', () => {
    const request = {
      id: 'main',
      method: 'POST',
      url: 'https://example.com/{secret:PATH_KEY}/rate?on={date:yyyyMMdd}',
      query: { token: '{secret:API_KEY}' },
      body: { key: '{secret:API_KEY}', on: '{date:yyyy}' },
      headers: { Authorization: 'Bearer {secret:API_KEY}' }
    }
    const field = { name: 'rate', type: 'text', path: '$.rate' }
    const item = { ...apiItem(), text: '{rate}', requests: [request], fields: [field] }
    expect(itemProblems(item)).toEqual([])
    expect(secretNamesOfRequest(request as never)).toEqual(['PATH_KEY', 'API_KEY'])
    expect(secretUsesOf({ topics: [{ fixedItems: [item as never] }] })).toEqual([
      { name: 'PATH_KEY', itemId: 'nbu-rates', requestId: 'main' },
      { name: 'API_KEY', itemId: 'nbu-rates', requestId: 'main' }
    ])
    expect(itemProblems({ ...item, link: 'https://example.com/{secret:API_KEY}' })).toEqual([
      'link: has {secret:API_KEY}; a variable is {date:<format>} of yyyy, yy, MM and dd'
    ])
    expect(itemProblems({ ...item, requests: [{ ...request, query: { token: '{secret:1bad}' } }] })).toEqual([
      'requests.0.query.token: has {secret:1bad}; a variable is {date:<format>} of yyyy, yy, MM and dd, or {secret:NAME} of a secret of the bot'
    ])
    expect(itemProblems({ ...item, requests: [{ ...request, headers: { 'X-A': '{key}' } }] })).toHaveLength(1)
    const hostIssue = 'requests.0.url: must not hold a {secret:NAME} in its host, and must start with https://'
    for (const url of [
      'https://{secret:HOST}.example.com/',
      'https://user:{secret:PASS}@example.com/',
      'https://example.com{secret:A}/',
      'https:///{secret:K}.evil.com/',
      'https:/{secret:K}.evil.com/',
      'https:\\\\{secret:K}.evil.com/',
      ' https://{secret:K}.evil.com/'
    ]) {
      expect(itemProblems({ ...item, requests: [{ ...request, url }] })).toContain(hostIssue)
    }
    expect(itemProblems({ ...item, requests: [{ ...request, secretHeaders: ['X-Key'] }] })).toEqual([
      'requests.0: Unrecognized key: "secretHeaders"'
    ])
  })

  it('lists the names that no request uses as none, and reads a request with no body or no variable', () => {
    const bare = { url: 'https://example.com/', query: {}, headers: {} }
    expect(secretNamesOfRequest(bare)).toEqual([])
    expect(secretNamesOfRequest({ ...bare, body: { key: '{secret:A}' }, headers: { X: '{secret:A}' } })).toEqual(['A'])
    expect(secretUsesOf({ topics: [{ fixedItems: [searchItem() as never] }, { fixedItems: [] }] })).toEqual([])
  })

  it('refuses days named twice', () => {
    expect(itemProblems({ ...searchItem(), weekdays: ['mon', 'mon'] })).toEqual(['weekdays: repeats a day'])
  })
})

describe("a bot's sources", () => {
  it('takes a domain of an internationalized top-level domain, and refuses an address in numbers (I-61)', () => {
    expect(domain.safeParse('xn--80aikifvh.xn--j1amh').success).toBe(true)
    expect(domain.safeParse('news.example.xn--p1ai').success).toBe(true)
    for (const refused of ['192.168.0.1', 'example.123', 'example.xn--', 'xn--j1amh', 'example.укр'])
      expect(domain.safeParse(refused).success).toBe(false)
  })

  it('refuses a source, a domain or a feed named twice', () => {
    const sources = clone(owner['sources'] as Json)
    const list = sources['sources'] as Json[]
    list.push({ ...(list[0] as Json), domains: ['a.com', 'a.com'] })
    list.push({
      ...(list[2] as Json),
      id: 'more',
      feeds: [
        { domain: 'a.com', url: 'https://a.com/rss' },
        { domain: 'a.com', url: 'https://a.com/2' }
      ]
    })
    expect(problemsOf(botSourcesSchema.safeParse(sources))).toEqual([
      'sources.3.domains.1: repeats the domain "a.com"',
      'sources.4.feeds.1: repeats the domain "a.com"',
      'sources.3.id: repeats the id "tavily"'
    ])
  })
})

describe('the routes of the bots', () => {
  it('describe the parameters of their paths', () => {
    const document = buildOpenApiDocument([API_ROUTES.getBot, API_ROUTES.listBots])
    expect(document.paths['/bots/{botId}']?.['get']).toHaveProperty('parameters', [
      { name: 'botId', in: 'path', required: true, schema: { type: 'string' } }
    ])
    expect(document.paths['/bots']?.['get']).not.toHaveProperty('parameters')
  })
})

describe('the secrets a user saves', () => {
  it('take a Telegram token of its shape and a key of a sane length', () => {
    expect(destinationTokenSchema.safeParse({ token: ` 123456789:${'A'.repeat(35)} ` }).data).toEqual({
      token: `123456789:${'A'.repeat(35)}`
    })
    expect(problemsOf(destinationTokenSchema.safeParse({ token: 'not a token' }))).toEqual([
      'token: must be a Telegram bot token, as @BotFather gives it'
    ])
    expect(apiKeySchema.safeParse({ key: 'tvly-'.padEnd(30, 'x') }).success).toBe(true)
    expect(apiKeySchema.safeParse({ key: 'short' }).success).toBe(false)
  })
})

describe('the queues of the runs', () => {
  it("name a group's queue of each stage and check a job's payload", () => {
    const runId = '00000000-0000-4000-8000-0000000000c1'

    expect(runsQueue().name).toBe('default.runs')
    expect(runsQueue('proxy').parse({ botId: runId, trigger: 'scheduled' })).toEqual({
      botId: runId,
      trigger: 'scheduled'
    })
    expect(stageQueue('search', 'proxy').name).toBe('proxy.search')
    expect(stageQueue('writing').parse({ runId })).toEqual({ runId })
    expect(() => stageQueue('publishing').parse({ runId: 'x' })).toThrow()
  })
})

describe('the jobs of the publishing and the maintenance', () => {
  it('name an action on the posts of a run, and the retention', () => {
    const runId = '00000000-0000-4000-8000-0000000000c1'

    expect(stageQueue('publishing').parse({ runId, action: 'resend' })).toEqual({ runId, action: 'resend' })
    expect(maintenanceQueue.parse({ task: 'retention' })).toEqual({ task: 'retention' })
    expect(() => maintenanceQueue.parse({ task: 'other' })).toThrow()
  })
})

describe('the feed addresses that are not HTTPS', () => {
  it('are those of the RSS sources and of Google News, whatever their letters, and the schema still takes them', () => {
    const sources = botSourcesSchema.parse({
      sources: [
        {
          id: 'rss',
          kind: 'rss',
          enabled: true,
          maxCandidates: 10,
          feeds: [
            { domain: 'a.example', url: 'HTTP://a.example/rss' },
            { domain: 'b.example', url: 'https://b.example/rss' }
          ]
        },
        {
          id: 'google-news',
          kind: 'google-news-rss',
          enabled: true,
          maxCandidates: 10,
          searchesPerRun: 1,
          edition: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' },
          url: 'http://news.example/rss'
        },
        // A search by a service has no address of a feed
        { id: 'tavily', kind: 'tavily', enabled: true, maxCandidates: 10, searchesPerRun: 1 }
      ]
    })

    expect(insecureFeedsOf(sources)).toEqual(['HTTP://a.example/rss', 'http://news.example/rss'])
  })
})

describe('the rules of the wait for a post that is reviewed (task 24.4)', () => {
  const withRules = (reviewRules: unknown): Json => ({ ...clone(owner), reviewBeforePublishing: true, reviewRules })
  const rules = { waitHours: 24, noExpiry: false, atEnd: 'drop', freeItems: false }

  it('read as a day, then dropped, the items kept, in a configuration stored before them', () => {
    const parsed = botConfigurationSchema.parse(without(owner, 'reviewRules'))

    expect(parsed.reviewRules).toEqual(rules)
  })

  it('take a time from an hour to a week, and refuse any other, or a part of an hour', () => {
    for (const waitHours of [1, 24, 168]) {
      expect(botConfigurationSchema.safeParse(withRules({ ...rules, waitHours })).success).toBe(true)
    }
    for (const waitHours of [0, 169, -3, 1.5, '24']) {
      expect(problemsOf(botConfigurationSchema.safeParse(withRules({ ...rules, waitHours })))).toHaveLength(1)
    }
  })

  it('take publishing at the end, the freeing of the items of a dropped post, and no expiry on its own', () => {
    for (const change of [
      { atEnd: 'publish' },
      { freeItems: true },
      { noExpiry: true },
      { noExpiry: true, waitHours: 168 }
    ]) {
      expect(botConfigurationSchema.safeParse(withRules({ ...rules, ...change })).success).toBe(true)
    }
    expect(botConfigurationSchema.safeParse(withRules({ ...rules, atEnd: 'keep' })).success).toBe(false)
  })

  it('refuse the choices that do not fit together, with the reason', () => {
    expect(
      problemsOf(botConfigurationSchema.safeParse(withRules({ ...rules, noExpiry: true, atEnd: 'publish' })))
    ).toEqual(['reviewRules.noExpiry: a post with no expiry has no end to publish at'])
    expect(
      problemsOf(botConfigurationSchema.safeParse(withRules({ ...rules, noExpiry: true, freeItems: true })))
    ).toEqual(['reviewRules.noExpiry: a post with no expiry is never dropped, so there is nothing to free'])
    expect(
      problemsOf(botConfigurationSchema.safeParse(withRules({ ...rules, atEnd: 'publish', freeItems: true })))
    ).toEqual(['reviewRules.freeItems: the items of a post that is published at the end are not freed'])
  })

  it('refuse a field that is not one of the rules', () => {
    expect(botConfigurationSchema.safeParse(withRules({ ...rules, extra: 1 })).success).toBe(false)
  })
})

// Since task 26.7 the three are offered; the hiding of a language that is still being written is tried with them named in preview by hand
describe('the language of a bot in a language that is in preview (task 26.1)', () => {
  beforeEach(() => {
    setPreviewLanguages(false, ['fr', 'de', 'pl'])
  })

  afterEach(() => {
    setPreviewLanguages(false)
  })

  it.each(['fr', 'de', 'pl'])(
    'is read in a stored configuration, and refused in a request to make or save a bot, in %s',
    (language) => {
      const configuration = { ...clone(owner), language }

      expect(botConfigurationSchema.safeParse(configuration).success).toBe(true)
      expect(createBotSchema.safeParse({ name: 'News', configuration }).success).toBe(false)
      expect(updateBotSchema.safeParse({ version: 1, configuration }).success).toBe(false)
      expect(saveDraftSchema.safeParse({ version: 1, configuration }).success).toBe(false)

      setPreviewLanguages(true)
      expect(createBotSchema.safeParse({ name: 'News', configuration }).success).toBe(true)
      expect(updateBotSchema.safeParse({ version: 1, configuration }).success).toBe(true)
      expect(saveDraftSchema.safeParse({ version: 1, configuration }).success).toBe(true)
    }
  )
})

describe("a bot's own checkbox of new sources (28.8)", () => {
  type WithOutlets = { sources: { outlets: Record<string, unknown> } }
  const withCheckbox = (value?: unknown): unknown => {
    const configuration = clone(owner) as WithOutlets
    if (value === undefined) delete configuration.sources.outlets['addByItself']
    else configuration.sources.outlets['addByItself'] = value
    return configuration
  }

  it('is on for a configuration stored before it, is kept when it is off, and takes no other value', () => {
    expect(botConfigurationSchema.parse(withCheckbox()).sources.outlets.addByItself).toBe(true)
    expect(botConfigurationSchema.parse(withCheckbox(false)).sources.outlets.addByItself).toBe(false)
    expect(botConfigurationSchema.safeParse(withCheckbox('no')).success).toBe(false)
  })
})
