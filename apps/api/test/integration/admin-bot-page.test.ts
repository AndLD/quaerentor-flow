import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import { adminBotDetailSchema, PERMISSION, roleSchema } from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// The page of a bot in the admin area (I-216): the answer holds what the page shows and nothing of what its user typed beside.

interface Topic {
  id: string
  name: string
  note?: string
  itemLimit?: number
  fixedItems?: unknown[]
}
const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as {
  topics: Topic[]
  include: { topicId: string; queries: string[] }[]
  description: string
  languageNotes: string[]
} & Record<string, unknown>
const ids = ['economy', 'armed-forces']
const topics = owner.topics
  .filter((topic) => ids.includes(topic.id))
  .map((topic) => ({
    ...topic,
    note: `a note of ${topic.id} for the model`,
    itemLimit: topic.id === 'economy' ? 5 : 3
  }))
const topicNames = topics.map(({ name }) => name)
const include = owner.include.filter((words) => ids.includes(words.topicId))
const configuration = {
  ...owner,
  tags: ['energy-news'],
  topics,
  include,
  reviewBeforePublishing: true,
  reviewRules: { waitHours: 12, noExpiry: false, atEnd: 'drop', freeItems: true },
  retention: { enabled: true, days: 14 }
}
const fixedItems = topics.reduce((sum, topic) => sum + (topic.fixedItems?.length ?? 0), 0)
const PRIVATE_FEED = 'https://private-feed.example/secret-section/rss.xml'
const PUBLIC_FEED = 'https://public-feed.example/open-section/rss.xml'

describe("the API's page of a bot in the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let VIEWER: SignedInUser
  let ANN: SignedInUser
  let botId: string
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()

  async function call(
    user: SignedInUser,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; text: string }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: user.cookie },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, text: await response.text() }
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_bot_page')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue }))
    await app.listen(0)
    url = await app.getUrl()
    const OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    const role = roleSchema.parse(
      JSON.parse(
        (await call(OWNER, 'POST', '/admin/roles', { name: 'bot watchers', permissions: [PERMISSION.BotsView] })).text
      )
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${VIEWER.id}/roles/${role.id}`)).status).toBe(200)
    ANN = await signedIn(url, cognito, 'ann@example.com')
    // The plan of a free user holds no fixed item: an admin raises it for this bot's data request
    const limits = {
      bots: null,
      topicsPerBot: null,
      runsPer24Hours: null,
      fixedItemsPerBot: 5,
      retentionDays: null,
      dataRequestTestsPerDay: null,
      sentenceLength: null,
      guestsPerBot: null
    }
    expect((await call(OWNER, 'PUT', `/admin/users/${ANN.id}/limits`, limits)).status).toBe(200)
    const created = await call(ANN, 'POST', '/bots', { name: 'News', configuration })
    expect(created.status).toBe(200)
    botId = (JSON.parse(created.text) as { id: string }).id
    for (const [address, isPrivate] of [
      [PRIVATE_FEED, true],
      [PUBLIC_FEED, false]
    ] as const) {
      expect(
        (
          await call(ANN, 'POST', `/bots/${botId}/sources`, {
            kind: 'feed',
            address,
            name: 'A feed',
            private: isPrivate
          })
        ).status
      ).toBe(200)
    }
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('answers with the fields that the page shows, and no address, query, note or request of the bot', async () => {
    const answer = await call(VIEWER, 'GET', `/admin/bots/${botId}`)
    expect(answer.status).toBe(200)

    const { bot, configuration: shown } = adminBotDetailSchema.parse(JSON.parse(answer.text))
    expect(bot).toMatchObject({ id: botId, name: 'News', owner: { id: ANN.id } })
    expect(shown).toEqual({
      topics: [
        { name: topicNames[0], itemLimit: 5 },
        { name: topicNames[1], itemLimit: 3 }
      ],
      tags: ['energy-news'],
      channels: ['@owner_channel'],
      itemLimit: owner.itemLimit,
      schedule: owner.schedule,
      timeZone: owner.timeZone,
      reviewBeforePublishing: true,
      reviewRules: { waitHours: 12, noExpiry: false, atEnd: 'drop', freeItems: true },
      fixedItems
    })
    expect(fixedItems).toBeGreaterThan(0)

    // The private feed, the public feed and the other feeds of the bot's sources, its data requests and its words for the search
    for (const hidden of [
      'private-feed.example',
      'secret-section',
      'public-feed.example',
      'open-section',
      'pravda.com.ua',
      'bank.gov.ua',
      'NBUStatService',
      ...include.flatMap(({ queries }) => queries),
      ...topics.map(({ note }) => note),
      owner.description,
      ...owner.languageNotes
    ]) {
      expect([hidden, answer.text.includes(hidden)]).toEqual([hidden, false])
    }
    expect(Object.keys(JSON.parse(answer.text) as object).sort()).toEqual(['bot', 'configuration'])
  })

  it("still gives the owner of the bot their own page of the bot's sources, with the feed's address", async () => {
    expect((await call(ANN, 'GET', `/bots/${botId}`)).text).toContain('private-feed.example')
  })
})
