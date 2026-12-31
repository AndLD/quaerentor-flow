import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  apiErrorSchema,
  type Bot,
  botSchema,
  botSourceListSchema,
  PERMISSION,
  roleSchema,
  STARTER_SET_MAX,
  starterCandidatesSchema,
  starterSetsSchema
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

/** What a new bot of the page names: one topic, no source and no schedule; the language is named so that the set of it is the one read. */
const newBotOf = (language: string): object => ({
  ...Object.fromEntries(Object.entries(fixture).filter(([key]) => !['schedule', 'language'].includes(key))),
  language,
  topics: fixture.topics.slice(0, 1).map((topic) => ({ ...topic, fixedItems: [] })),
  include: fixture.include.filter(({ topicId }) => topicId === fixture.topics[0]?.id),
  retention: { enabled: false, days: 14 },
  sources: { sources: [], blocked: [], leaveOutRussia: false }
})

describe("the API's starter sets of sources (28.9)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let users: number
  const cognito = new CognitoStub()
  const at = new Date('2026-12-31T10:00:00Z')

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

  const entry = async (
    kind: string,
    address: string,
    visibility = 'approved',
    feedState: string | null = null
  ): Promise<string> =>
    (
      await database.libraryEntry.create({
        data: {
          id: randomUUID(),
          kind,
          address,
          name: `Name of ${address}`,
          visibility,
          feedState: kind === 'feed' ? (feedState ?? 'answering') : null,
          createdAt: at,
          updatedAt: at
        }
      })
    ).id

  const give = (id: string, languages: string[]): ReturnType<typeof call> =>
    call(OWNER, 'PUT', `/admin/defaults/starter-sets/sources/${id}`, { languages })

  const setOf = async (language: string): Promise<string[]> =>
    (
      starterSetsSchema
        .parse((await call(OWNER, 'GET', '/admin/defaults/starter-sets')).body)
        .sets.find((set) => set.language === language)?.entries ?? []
    ).map(({ id }) => id)

  async function newBot(language: string): Promise<{ user: SignedInUser; bot: Bot }> {
    users += 1
    const user = await signedIn(url, cognito, `maker${String(users)}@example.com`)
    const made = await call(user, 'POST', '/bots', { name: 'News', configuration: newBotOf(language) })
    expect(made.status).toBe(200)
    return { user, bot: botSchema.parse(made.body) }
  }

  beforeAll(async () => {
    users = 0
    const test = await createTestDatabase('api_starter_sets')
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

  it('has every set empty at first, so that a new bot starts as before, with its two search services alone', async () => {
    const sets = starterSetsSchema.parse((await call(OWNER, 'GET', '/admin/defaults/starter-sets')).body)
    expect(sets.max).toBe(STARTER_SET_MAX)
    expect(sets.sets.map(({ language }) => language)).toEqual(['uk', 'en', 'ru', 'fr', 'de', 'pl'])
    expect(sets.sets.every(({ entries }) => entries.length === 0)).toBe(true)

    const { user, bot } = await newBot('uk')
    expect(bot.configuration.sources.sources.map(({ id }) => id)).toEqual(['google-news', 'bing-news'])
    expect(botSourceListSchema.parse((await call(user, 'GET', `/bots/${bot.id}/sources`)).body).sources).toEqual([])
  })

  it('finds the sources that may be given, approved ones, and a source stands in several sets chosen in one place', async () => {
    const bbc = await entry('feed', 'https://feeds.bbci.co.uk/ukrainian/rss.xml')
    await entry('outlet', 'bbc-waiting.example', 'pending')
    await entry('feed', 'https://dead.example/rss.xml', 'approved', 'dead')

    const found = starterCandidatesSchema.parse(
      (await call(OWNER, 'POST', '/admin/defaults/starter-sets/search', { search: 'bbc' })).body
    )
    expect(found.candidates.map(({ id }) => id)).toEqual([bbc])

    expect((await give(bbc, ['uk', 'ru'])).body).toEqual({ changed: true })
    expect(await setOf('uk')).toEqual([bbc])
    expect(await setOf('ru')).toEqual([bbc])
    expect((await give(bbc, ['ru'])).status).toBe(200)
    expect(await setOf('uk')).toEqual([])
    expect((await give(bbc, ['uk'])).status).toBe(200)
  })

  it('gives a new bot the set of its language: the feed in its configuration, marked as given at the start on its page of sources', async () => {
    const dw = await entry('outlet', 'dw.com')
    expect((await give(dw, ['uk', 'en'])).status).toBe(200)

    const { user, bot } = await newBot('uk')
    const ids = bot.configuration.sources.sources.map(({ id }) => id)
    expect(ids).toEqual(['google-news', 'bing-news', 'rss'])
    const listed = botSourceListSchema.parse((await call(user, 'GET', `/bots/${bot.id}/sources`)).body).sources
    // The feeds of the configuration come first, then the sites of the bot's set
    expect(listed.map(({ address, starter }) => [address, starter === true])).toEqual([
      ['https://feeds.bbci.co.uk/ukrainian/rss.xml', true],
      ['dw.com', true]
    ])

    // A set of another language is not given, and a bot that exists is not changed when a set changes
    const german = await newBot('de')
    expect(german.bot.configuration.sources.sources.map(({ id }) => id)).toEqual(['google-news', 'bing-news'])
    expect(
      botSourceListSchema.parse((await call(german.user, 'GET', `/bots/${german.bot.id}/sources`)).body).sources
    ).toEqual([])
    expect((await give(dw, [])).status).toBe(200)
    const again = botSourceListSchema.parse((await call(user, 'GET', `/bots/${bot.id}/sources`)).body).sources
    expect(again).toHaveLength(2)
    expect((await give(dw, ['uk'])).status).toBe(200)
  })

  it('takes a source out of a bot like any other, and a source given so is not counted among the users of a source', async () => {
    const one = await newBot('uk')
    const dw = (await database.libraryEntry.findFirstOrThrow({ where: { address: 'dw.com' } })).id
    await newBot('uk')
    await newBot('uk')

    expect(await database.libraryUse.count({ where: { entryId: dw, starter: true } })).toBeGreaterThanOrEqual(3)
    const library = await call(OWNER, 'POST', '/admin/library/search', { search: 'dw.com', state: 'any' })
    expect(JSON.stringify(library.body)).toContain('"dw.com"')
    expect(
      (await call(one.user, 'POST', `/bots/${one.bot.id}/sources/removals`, { kind: 'outlet', address: 'dw.com' }))
        .status
    ).toBe(200)
    const left = botSourceListSchema.parse((await call(one.user, 'GET', `/bots/${one.bot.id}/sources`)).body).sources
    expect(left.map(({ address }) => address)).toEqual(['https://feeds.bbci.co.uk/ukrainian/rss.xml'])
  })

  it('refuses a source that is not approved or does not answer, a set that is full, a stale order and an unknown language, with the reason', async () => {
    const waiting = await entry('outlet', 'waiting.example', 'pending')
    const rejected = await entry('outlet', 'rejected.example', 'rejected')
    const dead = await entry('feed', 'https://dead2.example/rss.xml', 'approved', 'dead')
    for (const id of [waiting, rejected, dead]) expect((await give(id, ['fr'])).status).toBe(422)
    expect((await give(randomUUID(), ['fr'])).status).toBe(404)
    expect((await give('not-an-id', ['fr'])).status).toBe(404)
    expect((await give(waiting, ['xx'])).status).toBe(400)
    expect((await give(waiting, ['fr', 'fr'])).status).toBe(400)

    const ids: string[] = []
    for (let n = 0; n < STARTER_SET_MAX; n += 1) {
      const id = await entry('outlet', `site${String(n)}.example`)
      ids.push(id)
      expect((await give(id, ['pl'])).status).toBe(200)
    }
    const more = await entry('outlet', 'more.example')
    expect((await give(more, ['pl'])).status).toBe(409)
    expect(await setOf('pl')).toEqual(ids)

    expect((await call(OWNER, 'PUT', '/admin/defaults/starter-sets/pl', { entries: [more] })).status).toBe(409)
    expect((await call(OWNER, 'PUT', '/admin/defaults/starter-sets/xx', { entries: [] })).status).toBe(404)
    const reordered = [...ids].reverse().slice(0, 3)
    expect((await call(OWNER, 'PUT', '/admin/defaults/starter-sets/pl', { entries: reordered })).body).toEqual({
      changed: true
    })
    expect(await setOf('pl')).toEqual(reordered)
  })

  it('is for defaults.manage alone, and each change is in the audit log', async () => {
    const some = (await database.libraryEntry.findFirstOrThrow({ where: { address: 'dw.com' } })).id
    for (const [method, path, body] of [
      ['GET', '/admin/defaults/starter-sets', undefined],
      ['POST', '/admin/defaults/starter-sets/search', {}],
      ['PUT', `/admin/defaults/starter-sets/sources/${some}`, { languages: ['uk'] }],
      ['PUT', '/admin/defaults/starter-sets/uk', { entries: [] }]
    ] as const) {
      expect(apiErrorSchema.parse((await call(VIEWER, method, path, body)).body).code).toBe('permission_missing')
    }

    const sources = await database.auditEntry.findMany({ where: { action: 'defaults.starter_source' } })
    const sets = await database.auditEntry.findMany({ where: { action: 'defaults.starter_set' } })
    expect(sources.length).toBeGreaterThanOrEqual(5)
    expect(
      sources.every(({ targetType, targetId }) => targetType === 'defaults' && targetId?.startsWith('starter-source:'))
    ).toBe(true)
    expect(sources.map(({ change }) => change)).toContainEqual({ languages: ['uk', 'ru'] })
    expect(sets.map(({ targetId }) => targetId)).toContain('starter-set:pl')
  })
})
