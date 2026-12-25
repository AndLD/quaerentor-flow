import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import { botSchema, type Bot } from '@quaerentor/contracts'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { testServices } from '../support/services.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// The marked-value test of the bots library over every open route of the phase (task 25.9): a bot whose every typed value says where it stands, and whose
// private values say that they are private, is published, liked, copied, promoted and put on the landing page; then each route that a visitor, a user or
// the owner may call is read, and what comes out is held to the list of what may be shown. The unit test of the view (25.1) does this for the one place that
// builds the view; this one holds that no route reaches around it.

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>

const MARK = /MARK<<([^>]+)>>/g
const PRIVATE = /PRIVATE<<([^>]+)>>/g
const mark = (place: string): string => `MARK<<${place}>>`
const secret = (place: string): string => `PRIVATE<<${place}>>`
const normalized = (place: string): string => place.replace(/\.\d+(?=\.|$)/g, '.*')

const TEMPLATE = 'configuration.destinations.*.template'
const LINES = ['header', 'subheader', 'summary', 'topic', 'topicNote', 'topicPart', 'item'] as const

/** Every place whose marked value may be in an open answer: the typed words that the page of a bot shows, and nothing else. */
const ALLOWED = new Set([
  'bot.name',
  'profile.description',
  'run.post',
  'configuration.description',
  'configuration.topics.*.name',
  'configuration.topics.*.note',
  'configuration.topics.*.parts.*.name',
  'configuration.include.*.words.*',
  'configuration.include.*.queries.*',
  ...LINES.map((line) => `${TEMPLATE}.${line}.text`),
  `${TEMPLATE}.footer.*.text`,
  `${TEMPLATE}.footer.*.prompt`,
  `${TEMPLATE}.footer.*.fallback`
])

/** What no answer of an open route may hold, whatever the bot: the channel, the data requests, the keys, the owner. */
const NEVER = [
  'private-media',
  'PRIVATE-MEDIA',
  'owner_channel',
  'NBUStatService',
  'bank.gov.ua',
  'fixedItems',
  'secretHeaders',
  'tokens',
  // A source that the author marked private (I-197): its address, its name and any word of its being there
  'hidden-source.example',
  'HiddenSourceName'
]

type Section = { text?: string; [key: string]: unknown }

/** The owner's configuration with every typed value marked by its place, and the private ones marked as private. */
function markedConfiguration(): Record<string, unknown> {
  const configuration = structuredClone(owner)
  configuration['description'] = mark('configuration.description')
  configuration['tags'] = ['markedtag']
  const topics = configuration['topics'] as Record<string, unknown>[]
  topics.forEach((topic, index) => {
    topic['name'] = mark(`configuration.topics.${String(index)}.name`)
    topic['note'] = mark(`configuration.topics.${String(index)}.note`)
    const parts = topic['parts'] as Record<string, unknown>[] | undefined
    parts?.forEach((part, at) => {
      part['name'] = mark(`configuration.topics.${String(index)}.parts.${String(at)}.name`)
    })
    // What a topic's fixed items say is in the posts alone, and the data behind them is never shown
    const fixed = topic['fixedItems'] as Record<string, unknown>[] | undefined
    fixed?.forEach((item, at) => {
      item['text'] = `${String(item['text'])} ${secret(`topics.${String(index)}.fixed.${String(at)}.text`)}`
      item['label'] = secret(`topics.${String(index)}.fixed.${String(at)}.label`)
    })
  })
  const include = configuration['include'] as { words: string[]; queries: string[] }[]
  include.forEach((each, index) => {
    each.words = each.words.map((_, at) => mark(`configuration.include.${String(index)}.words.${String(at)}`))
    each.queries = each.queries.map((_, at) => mark(`configuration.include.${String(index)}.queries.${String(at)}`))
  })
  const exclude = configuration['exclude'] as { group: string; words: string[] }[]
  exclude.forEach((each, index) => {
    each.group = secret(`exclude.${String(index)}.group`)
    each.words = each.words.map((_, at) => secret(`exclude.${String(index)}.words.${String(at)}`))
  })
  configuration['languageNotes'] = [secret('languageNotes.0')]
  const destination = (configuration['destinations'] as { template: Record<string, unknown> }[])[0]
  if (destination === undefined) throw new Error('the fixture has a destination')
  for (const line of LINES) {
    const section = destination.template[line] as Section
    section.text = `${String(section.text)} ${mark(`${TEMPLATE.replace('*', '0')}.${line}.text`)}`
  }
  const footer = destination.template['footer'] as Section[]
  footer.forEach((section, index) => {
    section.text = `${String(section.text)} ${mark(`${TEMPLATE.replace('*', '0')}.footer.${String(index)}.text`)}`
    if (section['prompt'] !== undefined) {
      section['prompt'] = mark(`${TEMPLATE.replace('*', '0')}.footer.${String(index)}.prompt`)
      section['fallback'] = mark(`${TEMPLATE.replace('*', '0')}.footer.${String(index)}.fallback`)
    }
  })
  // The address of the template's media is never shown
  destination.template['media'] = { kind: 'photo', url: 'https://private-media.example/photo.jpg?key=PRIVATE-MEDIA' }
  return configuration
}

describe('the open routes of the bots library, over a bot whose every value is marked (task 25.9)', () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let ANN: SignedInUser
  let BOB: SignedInUser
  let sourceId = ''
  const cognito = new CognitoStub()

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown; text: string }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    const text = await response.text()
    return { status: response.status, body: text === '' ? null : (JSON.parse(text) as unknown), text }
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_bots_library_open_routes')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    await raiseLimits(database, ANN.id)
    await raiseLimits(database, BOB.id)
    await database.user.update({ where: { id: ANN.id }, data: { name: 'Ann Smith' } })
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  /** The marks in an answer, also those that a post holds as Telegram's HTML writes them. */
  const marksOf = (text: string): string[] =>
    [...text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').matchAll(MARK)].map((found) =>
      normalized(String(found[1]))
    )

  /** What a visitor, another user and the owner read of the bot, by every open route, as the text of the answers. */
  async function answers(bot: Bot, madeBy: SignedInUser = ANN): Promise<{ route: string; text: string }[]> {
    const read: { route: string; text: string }[] = []
    for (const [who, user] of [
      ['a visitor', null],
      ['another user', madeBy === ANN ? BOB : ANN],
      ['the owner', madeBy]
    ] as const) {
      const asks: [string, string, unknown?][] = [
        ['POST', '/bots-library/search', {}],
        ['POST', '/bots-library/search', { text: 'MARK' }],
        ['POST', '/bots-library/search', { tags: ['markedtag'], language: 'uk', order: 'newest' }],
        ['POST', '/bots-library/search', { text: 'markedtag', order: 'last-run' }],
        ['GET', '/bots-library/landing'],
        ['GET', `/bots-library/bots/${bot.id}`],
        ['GET', `/bots-library/bots/${bot.id}/runs`]
      ]
      if (user !== null) {
        asks.push(
          ['GET', '/bots-library/tag-suggestions'],
          ['POST', '/bots-library/likes/mine', { botIds: [bot.id] }],
          ['GET', `/bots-library/bots/${bot.id}/copy`]
        )
      }
      for (const [method, path, body] of asks) {
        const answer = await call(user, method, path, body)
        expect({ route: `${who}: ${method} ${path}`, status: answer.status }).toEqual({
          route: `${who}: ${method} ${path}`,
          status: 200
        })
        read.push({ route: `${who}: ${method} ${path}`, text: answer.text })
      }
    }
    // The routes that change something answer with the state alone
    const liker = madeBy === ANN ? BOB : ANN
    const liked = await call(liker, 'PUT', `/bots-library/bots/${bot.id}/like`)
    expect(liked.status).toBe(200)
    read.push({ route: 'another user: PUT like', text: liked.text })
    const taken = await call(liker, 'DELETE', `/bots-library/bots/${bot.id}/like`)
    read.push({ route: 'another user: DELETE like', text: taken.text })
    return read
  }

  it('shows nothing of the bot at any route but what may be shown, marked or not, and nothing private of its owner', async () => {
    const created = await call(ANN, 'POST', '/bots', {
      name: mark('bot.name'),
      configuration: { ...markedConfiguration(), language: 'uk', timeZone: 'Europe/Kyiv' }
    })
    expect(created.status).toBe(200)
    const bot = botSchema.parse(created.body)
    sourceId = bot.id
    const published = await call(ANN, 'PUT', `/bots/${bot.id}/profile`, {
      published: true,
      description: mark('profile.description'),
      coverColor: 'teal'
    })
    expect(published.status).toBe(200)
    await database.botProfile.update({ where: { botId: bot.id }, data: { promotedOrder: 1, landingOrder: 1 } })
    const runId = crypto.randomUUID()
    const at = new Date('2026-12-23T08:30:00Z')
    await database.run.create({
      data: {
        id: runId,
        botId: bot.id,
        userId: ANN.id,
        botVersion: 1,
        trigger: 'scheduled',
        state: 'published',
        stages: {},
        createdAt: at,
        updatedAt: at
      }
    })
    await database.delivery.create({
      data: {
        runId,
        destinationId: 'main',
        botId: bot.id,
        chat: '@owner_channel',
        messages: [
          {
            kind: 'text',
            body: `<b>${mark('run.post').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</b> @owner_channel`,
            id: 1
          }
        ],
        state: 'delivered',
        createdAt: at,
        updatedAt: at
      }
    })

    // Two sources that an admin approved, one of them marked private by the author (I-197): the open routes show the first and say nothing of the other
    await database.libraryEntry.createMany({
      data: [
        ['Shown source', 'shown-source.example'],
        ['HiddenSourceName', 'hidden-source.example']
      ].map(([name, address]) => ({
        id: crypto.randomUUID(),
        kind: 'domain',
        address: String(address),
        name: String(name),
        visibility: 'approved',
        addedBy: ANN.id,
        createdAt: at,
        updatedAt: at
      }))
    })
    const entries = await database.libraryEntry.findMany({
      where: { address: { in: ['shown-source.example', 'hidden-source.example'] } },
      select: { id: true }
    })
    await database.libraryUse.createMany({
      data: entries.map(({ id }) => ({ botId: bot.id, entryId: id, createdAt: at }))
    })
    const marked = await call(ANN, 'POST', `/bots/${bot.id}/sources/marks`, {
      kind: 'domain',
      address: 'hidden-source.example',
      private: true
    })
    expect(marked.status).toBe(200)
    expect(marked.text).toContain('hidden-source.example')
    // What the library shows follows the next update of the bot there (I-199)
    expect((await call(ANN, 'POST', `/bots/${bot.id}/profile/snapshot`)).status).toBe(200)

    // The owner's own page of the bot holds the private values, so that their absence below is the routes' and not the test's
    const own = await call(ANN, 'GET', `/bots/${bot.id}`)
    expect([...own.text.matchAll(PRIVATE)].length).toBeGreaterThan(5)

    const read = await answers(bot)

    const seen = new Set<string>()
    for (const { route, text } of read) {
      for (const place of marksOf(text)) {
        expect({ route, place, allowed: ALLOWED.has(place) }).toEqual({ route, place, allowed: true })
        seen.add(place)
      }
      expect({ route, private: [...text.matchAll(PRIVATE)].map((found) => found[1]) }).toEqual({ route, private: [] })
      for (const word of [...NEVER, 'ann@example.com', ANN.id, BOB.id]) {
        expect({ route, leak: text.includes(word) ? word : null }).toEqual({ route, leak: null })
      }
    }
    // The page of the bot shows every kind of typed value that the list names, so that the test is not empty of what it holds
    for (const place of ALLOWED) {
      if (place.endsWith('.note') || place.includes('.parts.')) continue
      expect({ place, seen: seen.has(place) }).toEqual({ place, seen: true })
    }
    expect(seen.has('configuration.topics.*.note')).toBe(true)
    // The other source is on the page, so that the absence of the private one is a choice of the page and not an empty list
    expect(
      read.some(
        ({ route, text }) => route.endsWith(`GET /bots-library/bots/${bot.id}`) && text.includes('shown-source.example')
      )
    ).toBe(true)
  })

  it('names nobody of a bot published anonymously, at any route, though its author has a name', async () => {
    await database.user.update({ where: { id: BOB.id }, data: { name: 'Bob Brown' } })
    const created = await call(BOB, 'POST', '/bots', {
      name: 'Anonymous news',
      configuration: { ...markedConfiguration(), language: 'uk', timeZone: 'Europe/Kyiv' }
    })
    const bot = botSchema.parse(created.body)
    const profile = await call(BOB, 'PUT', `/bots/${bot.id}/profile`, { published: true, anonymous: true })
    expect({ status: profile.status, body: profile.text.slice(0, 200) }).toEqual({
      status: 200,
      body: profile.text.slice(0, 200)
    })

    const read = await answers(bot, BOB)

    for (const { route, text } of read) {
      expect({ route, leak: text.includes('Bob Brown') ? 'Bob Brown' : null }).toEqual({ route, leak: null })
      expect({ route, leak: text.includes('bob@example.com') ? 'email' : null }).toEqual({ route, leak: null })
    }
    expect(read.some(({ text }) => text.includes('Anonymous news'))).toBe(true)
  })

  it('makes a copy that holds the same marks and none that are private, with no channel, key or request', async () => {
    const source = sourceId
    expect(source).not.toBe('')

    const copied = await call(BOB, 'POST', `/bots-library/bots/${source}/copy`, {})
    expect(copied.status).toBe(200)
    const { botId } = copied.body as { botId: string }
    const read = await call(BOB, 'GET', `/bots/${botId}`)
    const copy = botSchema.parse(read.body)

    for (const place of marksOf(read.text))
      expect({ place, allowed: ALLOWED.has(place) }).toEqual({ place, allowed: true })
    expect([...read.text.matchAll(PRIVATE)]).toEqual([])
    expect(copy.configuration.destinations).toEqual([])
    expect(copy.configuration.topics.flatMap(({ fixedItems }) => fixedItems)).toEqual([])
    expect(copy.configuration.exclude).toEqual([])
    // The copy takes the source that the page shows, and none that its author marked private
    const copiedSources = await call(BOB, 'GET', `/bots/${botId}/sources`)
    expect(copiedSources.text).toContain('shown-source.example')
    expect(copiedSources.text).not.toContain('hidden-source.example')
    for (const word of [
      ...NEVER.filter((word) => word !== 'fixedItems' && word !== 'tokens'),
      'ann@example.com',
      ANN.id
    ]) {
      expect(read.text).not.toContain(word)
    }
  })
})
