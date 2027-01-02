import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  apiErrorSchema,
  type Bot,
  botSchema,
  type BotLanguage,
  bingNewsSourceOf as startingBingNews,
  googleNewsSourceOf as startingGoogleNews,
  LAST_SEARCH_SERVICE,
  PERMISSION,
  roleSchema,
  serviceDefaultsSchema,
  type Source,
  withSearchBudgetOf
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const fixture = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as { topics: { id: string; fixedItems?: unknown[] }[]; include: { topicId: string }[]; sources: object } & Record<
  string,
  unknown
>

/** What a new bot of the page names: one topic, no source, no language and no schedule, so that the server gives it the sources, the language and the schedule. */
const withoutSources = {
  ...Object.fromEntries(Object.entries(fixture).filter(([key]) => !['schedule', 'language'].includes(key))),
  topics: fixture.topics.slice(0, 1).map((topic) => ({ ...topic, fixedItems: [] })),
  include: fixture.include.filter(({ topicId }) => topicId === fixture.topics[0]?.id),
  retention: { enabled: false, days: 14 },
  sources: { sources: [], blocked: [], leaveOutRussia: false }
}

// A new bot is saved with the room for each of its queries (I-256), the starting services too
const QUERIES = withoutSources.include.reduce(
  (sum, entry) => sum + ((entry as { queries?: unknown[] }).queries?.length ?? 0),
  0
)
const googleNewsSourceOf = (language: BotLanguage): Source => withSearchBudgetOf(startingGoogleNews(language), QUERIES)
const bingNewsSourceOf = (language: BotLanguage): Source => withSearchBudgetOf(startingBingNews(language), QUERIES)

describe("the API's search services of a new bot (28.7)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let users: number
  const cognito = new CognitoStub()

  async function call(
    user: SignedInUser,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: user.cookie },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json() }
  }

  const choose = (googleNews: boolean, bingNews: boolean): ReturnType<typeof call> =>
    call(OWNER, 'PUT', '/admin/defaults/new-bot-search', { googleNews, bingNews })

  /** A bot made by a user who has made none, as the page makes it: the configuration names no source. */
  async function madeBy(configuration: object = withoutSources): Promise<{ user: SignedInUser; bot: Bot }> {
    users += 1
    const user = await signedIn(url, cognito, `maker${String(users)}@example.com`)
    const made = await call(user, 'POST', '/bots', { name: 'News', configuration })
    expect(made.status).toBe(200)
    return { user, bot: botSchema.parse(made.body) }
  }
  const newBot = async (configuration?: object): Promise<Bot> => (await madeBy(configuration)).bot

  const sourcesOf = (bot: { configuration: { sources: { sources: unknown[] } } }): unknown[] =>
    bot.configuration.sources.sources

  beforeAll(async () => {
    users = 0
    const test = await createTestDatabase('api_new_bot_search')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'watchers', permissions: [PERMISSION.DashboardView] })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${VIEWER.id}/roles/${role.id}`)).status).toBe(200)
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('starts with Google News on and Bing News off, both in the card of a new bot, in the language of the bot', async () => {
    const answered = serviceDefaultsSchema.parse((await call(OWNER, 'GET', '/admin/defaults')).body)
    expect(answered.newBotSearch).toEqual({ googleNews: true, bingNews: false })

    const bot = await newBot()
    const language: BotLanguage = bot.configuration.language
    expect(sourcesOf(bot)).toEqual([googleNewsSourceOf(language), { ...bingNewsSourceOf(language), enabled: false }])
  })

  it('gives the next new bot the pair that an admin chose, and changes no bot that exists', async () => {
    const { user, bot: before } = await madeBy()

    expect((await choose(true, true)).body).toEqual({ changed: true })
    const both = await newBot()
    expect(sourcesOf(both)).toEqual([
      googleNewsSourceOf(both.configuration.language),
      bingNewsSourceOf(both.configuration.language)
    ])

    expect((await choose(false, true)).status).toBe(200)
    const bingOnly = await newBot()
    expect(sourcesOf(bingOnly)).toEqual([
      { ...googleNewsSourceOf(bingOnly.configuration.language), enabled: false },
      bingNewsSourceOf(bingOnly.configuration.language)
    ])

    // The bots made before the changes are as they were
    const again = botSchema.parse((await call(user, 'GET', `/bots/${before.id}`)).body)
    expect(sourcesOf(again)).toEqual([
      googleNewsSourceOf(again.configuration.language),
      { ...bingNewsSourceOf(again.configuration.language), enabled: false }
    ])
    expect(again.version).toBe(1)

    expect((await choose(true, false)).status).toBe(200)
  })

  it('gives a bot that names a language the sources of that language, as a bot made from a sentence is made', async () => {
    const russian = await newBot({ ...withoutSources, language: 'ru' })

    expect(sourcesOf(russian)).toEqual([googleNewsSourceOf('ru'), { ...bingNewsSourceOf('ru'), enabled: false }])
  })

  it('keeps the sources that a request names, and the sites that its user left out beside the ones it is given', async () => {
    const tavily = { id: 'tavily', kind: 'tavily', enabled: true, maxCandidates: 30, searchesPerRun: 1, domains: [] }
    const named = await newBot({ ...withoutSources, sources: { ...withoutSources.sources, sources: [tavily] } })
    expect(sourcesOf(named)).toEqual([expect.objectContaining({ id: 'tavily' })])

    const left = await newBot({
      ...withoutSources,
      sources: { sources: [], blocked: ['a.example'], leaveOutRussia: true }
    })
    expect(sourcesOf(left)).toHaveLength(2)
    expect(left.configuration.sources).toMatchObject({ blocked: ['a.example'], leaveOutRussia: true })
  })

  it('refuses to switch off the last service that is on, with the reason, and keeps the pair it had', async () => {
    expect((await choose(false, true)).status).toBe(200)
    const refused = await choose(false, false)

    expect(refused.status).toBe(400)
    expect(JSON.stringify(refused.body)).toContain(LAST_SEARCH_SERVICE)
    expect(apiErrorSchema.safeParse(refused.body).success).toBe(true)
    expect(serviceDefaultsSchema.parse((await call(OWNER, 'GET', '/admin/defaults')).body).newBotSearch).toEqual({
      googleNews: false,
      bingNews: true
    })
    expect((await call(OWNER, 'PUT', '/admin/defaults/new-bot-search', { googleNews: true })).status).toBe(400)
    expect(
      (await call(OWNER, 'PUT', '/admin/defaults/new-bot-search', { googleNews: 1, bingNews: false })).status
    ).toBe(400)
    expect((await choose(true, false)).status).toBe(200)
  })

  it('is for defaults.manage alone, and each change is in the audit log', async () => {
    for (const [method, path, body] of [
      ['PUT', '/admin/defaults/new-bot-search', { googleNews: true, bingNews: false }],
      ['GET', '/admin/defaults', undefined]
    ] as const) {
      expect(apiErrorSchema.parse((await call(VIEWER, method, path, body)).body).code).toBe('permission_missing')
    }
    const entries = await database.auditEntry.findMany({
      where: { action: 'defaults.new_bot_search' },
      orderBy: { at: 'asc' }
    })

    expect(entries.length).toBeGreaterThanOrEqual(4)
    expect(
      entries.every(({ targetType, targetId }) => targetType === 'defaults' && targetId === 'new-bot-search')
    ).toBe(true)
    expect(entries.map(({ change }) => change)).toContainEqual({ googleNews: false, bingNews: true })
  })
})
