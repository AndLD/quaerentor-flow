import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import { botSchema, type Bot } from '@quaerentor/contracts'
import type { Database } from '@quaerentor/modules/database'
import { generateSecretKeyPair, HybridSecretEncrypter } from '@quaerentor/modules/secrets'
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
/** The value of a secret of a request (I-196): never in an answer, whatever the route. */
const SECRET_VALUE = secret('request-secret.value')

/** What no answer of an open route may hold, whatever the bot: the channel, the keys, the owner, the review. */
const NEVER = [
  'owner_channel',
  'secretHeaders',
  'tokens',
  'reviewRules',
  'waitHours',
  'reviewBeforePublishing',
  // A source that the author marked private (I-197): its address, its name and any word of its being there
  'hidden-source.example',
  'HiddenSourceName',
  'hidden-feed.example',
  // A source that nobody approved and its author marked private, and the name that another person typed for one that waits (I-201)
  'hidden-waiting.example',
  'WaitingTypedName'
]

type Section = { text?: string; [key: string]: unknown }

/** The owner's configuration with every typed value marked by its place. */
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
    // What a fixed item says, with its data requests (I-193): the address, a query, a header, a body and the name of a secret are shown as typed
    const fixed = topic['fixedItems'] as Record<string, unknown>[] | undefined
    fixed?.forEach((item, at) => {
      const place = `configuration.topics.${String(index)}.fixedItems.${String(at)}`
      item['text'] = `${String(item['text'])} ${mark(`${place}.text`)}`
      item['label'] = mark(`${place}.label`)
      const requests = item['requests'] as Record<string, unknown>[]
      requests.forEach((request, number) => {
        const where = `${place}.requests.${String(number)}`
        request['url'] = `${String(request['url'])}&m=${mark(`${where}.url`)}`
        request['query'] = { ...(request['query'] as object), asked: mark(`${where}.query`) }
        request['headers'] = { 'X-Rates': '{secret:RATES_KEY}', 'X-Note': mark(`${where}.headers`) }
        request['body'] = { sent: mark(`${where}.body`) }
        request['method'] = 'POST'
      })
    })
  })
  const include = configuration['include'] as { words: string[]; queries: string[] }[]
  include.forEach((each, index) => {
    each.words = each.words.map((_, at) => mark(`configuration.include.${String(index)}.words.${String(at)}`))
    each.queries = each.queries.map((_, at) => mark(`configuration.include.${String(index)}.queries.${String(at)}`))
  })
  const exclude = configuration['exclude'] as { group: string; words: string[] }[]
  exclude.forEach((each, index) => {
    each.group = mark(`configuration.exclude.${String(index)}.group`)
    each.words = each.words.map((_, at) => mark(`configuration.exclude.${String(index)}.words.${String(at)}`))
  })
  configuration['languageNotes'] = [mark('configuration.languageNotes.0')]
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
  // The address of the template's media is a setting of the template, shown as typed
  destination.template['media'] = { kind: 'photo', url: `https://media.example/photo.jpg?m=${mark('media.url')}` }
  // The bot's own channel is taken out of a text by its exact name, wherever it stands
  const header = destination.template['header'] as Section
  header.text = `${String(header.text)} join @owner_channel or https://t.me/owner_channel`
  // The review before publishing is the author's affair
  configuration['reviewBeforePublishing'] = true
  // Two feeds of the bot's own sources, one of which its author keeps private (I-197)
  configuration['sources'] = {
    ...(configuration['sources'] as object),
    sources: [
      {
        id: 'rss',
        kind: 'rss',
        enabled: true,
        maxCandidates: 30,
        feeds: [
          { domain: 'shown-feed.example', url: 'https://shown-feed.example/rss.xml' },
          { domain: 'hidden-feed.example', url: 'https://hidden-feed.example/rss.xml' }
        ]
      }
    ]
  }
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
    app = await createApp(
      { logger: false },
      testServices({
        database,
        identity: stubIdentity(cognito),
        encrypter: new HybridSecretEncrypter(generateSecretKeyPair('2026-12').publicKey)
      })
    )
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
        ['GET', '/bots-library/landing/uk'],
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
    const configuration = { ...markedConfiguration(), language: 'uk', timeZone: 'Europe/Kyiv' }
    // Every typed value that the page must show, by its place
    const placed = new Set([...marksOf(JSON.stringify(configuration)), 'bot.name', 'profile.description'])
    const created = await call(ANN, 'POST', '/bots', { name: mark('bot.name'), configuration })
    expect(created.status).toBe(200)
    const bot = botSchema.parse(created.body)
    sourceId = bot.id
    // The value of a secret that the bot's requests use is kept apart: it comes out of no route
    expect(
      (await call(ANN, 'PUT', `/bots/${bot.id}/request-secrets/RATES_KEY`, { value: SECRET_VALUE, origins: [] })).status
    ).toBe(200)
    const published = await call(ANN, 'PUT', `/bots/${bot.id}/profile`, {
      published: true,
      description: mark('profile.description'),
      coverColor: 'teal'
    })
    expect(published.status).toBe(200)
    await database.botProfile.update({ where: { botId: bot.id }, data: { promotedOrder: 1 } })
    await database.botLandingList.create({ data: { language: 'uk', version: 1, updatedAt: new Date() } })
    await database.botLandingBot.create({ data: { language: 'uk', botId: bot.id, position: 1 } })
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
    // A source that no admin approved is public all the same (I-201): waiting for the review, rejected or found by the runs, and by its address alone; the one marked private is not
    const unapproved: [string, string, boolean, boolean][] = [
      ['pending-source.example', 'pending', false, false],
      ['rejected-source.example', 'rejected', false, false],
      ['found-source.example', 'pending', true, false],
      ['hidden-waiting.example', 'pending', false, true]
    ]
    for (const [address, visibility, found, hidden] of unapproved) {
      const id = crypto.randomUUID()
      await database.libraryEntry.create({
        data: {
          id,
          kind: 'domain',
          address,
          name: 'WaitingTypedName',
          visibility,
          addedBy: ANN.id,
          createdAt: at,
          updatedAt: at
        }
      })
      await database.libraryUse.create({
        data: { botId: bot.id, entryId: id, found, private: hidden, createdAt: at }
      })
    }
    // The feeds of the bot's own sources: one shown, one marked private
    await database.libraryEntry.createMany({
      data: ['shown-feed.example', 'hidden-feed.example'].map((host) => ({
        id: crypto.randomUUID(),
        kind: 'feed',
        address: `https://${host}/rss.xml`,
        name: host,
        visibility: 'approved',
        feedState: 'answering',
        addedBy: ANN.id,
        createdAt: at,
        updatedAt: at
      }))
    })
    const feeds = await database.libraryEntry.findMany({ where: { kind: 'feed' }, select: { id: true } })
    await database.libraryUse.createMany({
      data: feeds.map(({ id }) => ({ botId: bot.id, entryId: id, createdAt: at }))
    })
    const markedFeed = await call(ANN, 'POST', `/bots/${bot.id}/sources/marks`, {
      kind: 'feed',
      address: 'https://hidden-feed.example/rss.xml',
      private: true
    })
    expect(markedFeed.status).toBe(200)
    // What the library shows follows the next update of the bot there (I-199)
    expect((await call(ANN, 'POST', `/bots/${bot.id}/profile/snapshot`)).status).toBe(200)

    // The owner's own page of the bot holds the private values, so that their absence below is the routes' and not the test's
    const own = await call(ANN, 'GET', `/bots/${bot.id}`)
    for (const held of ['owner_channel', 'reviewBeforePublishing', '{secret:RATES_KEY}'])
      expect(own.text).toContain(held)

    const read = await answers(bot)

    const seen = new Set<string>()
    for (const { route, text } of read) {
      for (const place of marksOf(text)) {
        expect({ route, place, allowed: placed.has(place) || place === 'run.post' }).toEqual({
          route,
          place,
          allowed: true
        })
        seen.add(place)
      }
      expect({ route, private: [...text.matchAll(PRIVATE)].map((found) => found[1]) }).toEqual({ route, private: [] })
      for (const word of [...NEVER, 'ann@example.com', ANN.id, BOB.id]) {
        expect({ route, leak: text.includes(word) ? word : null }).toEqual({ route, leak: null })
      }
    }
    // The page of the bot shows every typed value of its configuration, by every place, and the names of its secrets with their hosts, never a value
    const page = read.find(
      ({ route }) => route.startsWith('a visitor') && route.endsWith(`GET /bots-library/bots/${bot.id}`)
    )
    expect(new Set(marksOf(page?.text ?? ''))).toEqual(placed)
    expect(page?.text).toContain('RATES_KEY')
    expect(page?.text).toContain('bank.gov.ua')
    expect(page?.text).toContain('[channel]')
    expect(page?.text).toContain('shown-feed.example')
    // The other source is on the page, so that the absence of the private one is a choice of the page and not an empty list
    expect(
      read.some(
        ({ route, text }) => route.endsWith(`GET /bots-library/bots/${bot.id}`) && text.includes('shown-source.example')
      )
    ).toBe(true)
    // So are the sources that no admin approved, by their addresses, and one that its runs found is told so (I-201)
    for (const address of ['pending-source.example', 'rejected-source.example', 'found-source.example']) {
      expect({ address, shown: page?.text.includes(address) }).toEqual({ address, shown: true })
    }
    expect(page?.text).toMatch(/"address":"found-source\.example","name":"found-source\.example","found":true/)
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

  it('makes a copy that holds the same marks and none that are private, with no channel, no key and no value of a secret (I-193)', async () => {
    const source = sourceId
    expect(source).not.toBe('')

    const copied = await call(BOB, 'POST', `/bots-library/bots/${source}/copy`, {})
    expect(copied.status).toBe(200)
    const { botId } = copied.body as { botId: string }
    const read = await call(BOB, 'GET', `/bots/${botId}`)
    const copy = botSchema.parse(read.body)

    // The page and the copy hold the same: every marked place of the configuration, the description of the profile aside
    const page = await call(null, 'GET', `/bots-library/bots/${source}`)
    const shown = new Set(marksOf(page.text))
    shown.delete('profile.description')
    expect(new Set(marksOf(read.text))).toEqual(shown)
    expect([...read.text.matchAll(PRIVATE)]).toEqual([])
    expect(copy.configuration.destinations).toEqual([])
    expect(copy.configuration.keptTemplates).toHaveLength(1)
    expect(copy.configuration.reviewBeforePublishing).toBe(false)
    expect(copy.configuration.topics.flatMap(({ fixedItems }) => fixedItems).length).toBeGreaterThan(0)
    expect(read.text).toContain('{secret:RATES_KEY}')
    // The copy holds no value of the secret: the name is asked for, and the copier gives their own
    const names = await call(BOB, 'GET', `/bots/${botId}/request-secrets`)
    expect(names.status).toBe(200)
    expect(names.text).not.toContain('PRIVATE')
    expect(copy.configuration.exclude.length).toBeGreaterThan(0)
    const copiedSources = await call(BOB, 'GET', `/bots/${botId}/sources`)
    expect(copiedSources.text).toContain('shown-source.example')
    // A site that no admin approved is in the copy, and the one that the runs found stays so (I-201)
    expect(copiedSources.text).toContain('pending-source.example')
    expect(copiedSources.text).toContain('rejected-source.example')
    // The name that Ann typed for them reaches no one else, not even the person who copies
    expect(copiedSources.text).not.toContain('WaitingTypedName')
    const copiedFound = (
      JSON.parse(copiedSources.text) as { sources: { address: string; found: boolean; private: boolean }[] }
    ).sources
    expect(copiedFound.find(({ address }) => address === 'found-source.example')).toMatchObject({
      found: true,
      private: false
    })
    expect(copiedFound.every(({ private: kept }) => !kept)).toBe(true)
    expect(read.text).toContain('shown-feed.example')
    expect(copiedSources.text).not.toContain('hidden-source.example')
    for (const word of [
      ...NEVER.filter((word) => !['tokens', 'reviewRules', 'waitHours', 'reviewBeforePublishing'].includes(word)),
      'ann@example.com',
      ANN.id
    ]) {
      expect(read.text).not.toContain(word)
    }
  })
})
