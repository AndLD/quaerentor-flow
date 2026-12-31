import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  adminBotSourcesSchema,
  adminOutletListSchema,
  adminOutletSchema,
  apiErrorSchema,
  feedSearchQueuedSchema,
  libraryQueue,
  outletSettingsSchema,
  PERMISSION,
  roleSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as { topics: { id: string; fixedItems?: unknown[] }[]; include: { topicId: string }[] } & Record<string, unknown>
const ids = ['armed-forces', 'mobilisation']
const configuration = {
  ...owner,
  topics: owner.topics.filter((topic) => ids.includes(topic.id)).map((topic) => ({ ...topic, fixedItems: [] })),
  include: owner.include.filter((words) => ids.includes(words.topicId)),
  retention: { enabled: true, days: 14 }
}
const NONE = '00000000-0000-4000-8000-00000000ffff'
const at = new Date('2026-12-23T10:00:00Z')

describe("the API's search in the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  const queue = new InMemoryJobQueue()
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let ANN: SignedInUser
  let botId: string
  let outletId: string
  const cognito = new CognitoStub()

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json() }
  }

  const code = (answer: { body: unknown }): string => apiErrorSchema.parse(answer.body).code
  const audited = (action: string): Promise<{ targetId: string | null; change: unknown }[]> =>
    database.auditEntry.findMany({ where: { action }, select: { targetId: true, change: true } })

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_search')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'watchers', permissions: [PERMISSION.BotsView] })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${VIEWER.id}/roles/${role.id}`)).status).toBe(200)
    ANN = await signedIn(url, cognito, 'ann@example.com')
    botId = ((await call(ANN, 'POST', '/bots', { name: 'News', configuration })).body as { id: string }).id
    outletId = (
      await database.libraryEntry.create({
        data: {
          id: crypto.randomUUID(),
          kind: 'outlet',
          address: 'news.example',
          name: 'news.example',
          visibility: 'pending',
          createdAt: at,
          updatedAt: at
        }
      })
    ).id
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it("lists a bot's sources to one who views bots, and switches one as a new version of the bot's settings, audited", async () => {
    const listed = adminBotSourcesSchema.parse((await call(VIEWER, 'GET', `/admin/bots/${botId}/sources`)).body)
    const [first] = listed.sources
    if (first === undefined) throw new Error('the bot has no source')
    expect(code(await call(VIEWER, 'PUT', `/admin/bots/${botId}/sources/${first.id}`, { enabled: false }))).toBe(
      'permission_missing'
    )

    const off = adminBotSourcesSchema.parse(
      (await call(OWNER, 'PUT', `/admin/bots/${botId}/sources/${first.id}`, { enabled: !first.enabled })).body
    )
    expect(off.sources[0]?.enabled).toBe(!first.enabled)
    const bot = (await call(ANN, 'GET', `/bots/${botId}`)).body as { version: number }
    expect(bot.version).toBe(2)
    expect(await audited('bot.source_switch')).toEqual([
      { targetId: botId, change: { source: first.id, enabled: !first.enabled } }
    ])

    expect((await call(OWNER, 'PUT', `/admin/bots/${botId}/sources/nope`, { enabled: true })).status).toBe(404)
    expect((await call(OWNER, 'PUT', `/admin/bots/${NONE}/sources/${first.id}`, { enabled: true })).status).toBe(404)
    expect((await call(OWNER, 'GET', '/admin/bots/not-an-id/sources')).status).toBe(404)
    expect((await call(OWNER, 'PUT', `/admin/bots/${botId}/sources/${first.id}`, { enabled: 'yes' })).status).toBe(400)
  })

  it('lets the outlets be read by the library or the outlets permission, and nobody else', async () => {
    expect(code(await call(VIEWER, 'POST', '/admin/outlets/search', {}))).toBe('permission_missing')
    expect((await call(ANN, 'POST', '/admin/outlets/search', {})).status).toBe(403)
    expect((await call(null, 'POST', '/admin/outlets/search', {})).status).toBe(401)

    const all = adminOutletListSchema.parse((await call(OWNER, 'POST', '/admin/outlets/search', {})).body)
    expect(all.outlets).toMatchObject([{ id: outletId, domain: 'news.example', on: true, feed: null }])
    const none = adminOutletListSchema.parse(
      (await call(OWNER, 'POST', '/admin/outlets/search', { search: 'zzz', feed: 'with' })).body
    )
    expect(none.outlets).toEqual([])
    expect((await call(OWNER, 'POST', '/admin/outlets/search', { feed: 'some' })).status).toBe(400)
  })

  it("switches the bots' taking of new sources off and on for the whole service, audited, and tells every signed-in user which it is (28.8)", async () => {
    expect(outletSettingsSchema.parse((await call(OWNER, 'GET', '/admin/outlet-settings')).body)).toEqual({
      botsTakeSources: true
    })
    expect(code(await call(VIEWER, 'GET', '/admin/outlet-settings'))).toBe('permission_missing')
    expect(code(await call(VIEWER, 'PUT', '/admin/outlet-settings', { botsTakeSources: false }))).toBe(
      'permission_missing'
    )
    expect((await call(ANN, 'PUT', '/admin/outlet-settings', { botsTakeSources: false })).status).toBe(403)
    expect((await call(null, 'GET', '/outlet-settings')).status).toBe(401)
    expect((await call(OWNER, 'PUT', '/admin/outlet-settings', { botsTakeSources: 'no' })).status).toBe(400)
    expect((await call(OWNER, 'PUT', '/admin/outlet-settings', {})).status).toBe(400)

    expect(
      outletSettingsSchema.parse((await call(OWNER, 'PUT', '/admin/outlet-settings', { botsTakeSources: false })).body)
    ).toEqual({ botsTakeSources: false })
    expect(outletSettingsSchema.parse((await call(ANN, 'GET', '/outlet-settings')).body)).toEqual({
      botsTakeSources: false
    })
    await call(OWNER, 'PUT', '/admin/outlet-settings', { botsTakeSources: true })
    expect(outletSettingsSchema.parse((await call(ANN, 'GET', '/outlet-settings')).body)).toEqual({
      botsTakeSources: true
    })
    expect(await audited('outlets.take_sources')).toEqual([
      { targetId: null, change: { botsTakeSources: false } },
      { targetId: null, change: { botsTakeSources: true } }
    ])
  })

  it('switches an outlet off and on, audited', async () => {
    expect(
      adminOutletSchema.parse((await call(OWNER, 'PUT', `/admin/outlets/${outletId}`, { on: false })).body).on
    ).toBe(false)
    expect((await database.libraryEntry.findUniqueOrThrow({ where: { id: outletId } })).visibility).toBe('rejected')
    expect(
      adminOutletSchema.parse((await call(OWNER, 'PUT', `/admin/outlets/${outletId}`, { on: true })).body).on
    ).toBe(true)
    // Back on, it is a source that waits for its review, as it was: it is not suggested to anyone
    expect((await database.libraryEntry.findUniqueOrThrow({ where: { id: outletId } })).visibility).toBe('pending')
    expect(await audited('outlet.switch')).toEqual([
      { targetId: outletId, change: { on: false } },
      { targetId: outletId, change: { on: true } }
    ])
    expect((await call(OWNER, 'PUT', `/admin/outlets/${NONE}`, { on: true })).status).toBe(404)
    expect((await call(OWNER, 'PUT', `/admin/outlets/${outletId}`, {})).status).toBe(400)
  })

  it('gives an outlet a feed by hand, keeps the host and not the address in the log, and takes it away', async () => {
    expect(
      (await call(OWNER, 'PUT', `/admin/outlets/${outletId}/feed`, { address: 'http://news.example/rss' })).status
    ).toBe(422)
    const chosen = adminOutletSchema.parse(
      (await call(OWNER, 'PUT', `/admin/outlets/${outletId}/feed`, { address: 'https://news.example/rss?key=s3cret' }))
        .body
    )
    expect(chosen.feed).toMatchObject({ address: 'https://news.example/rss?key=s3cret', byHand: true, checked: false })
    const entry = await database.libraryEntry.findUniqueOrThrow({ where: { id: chosen.feed?.id ?? NONE } })
    expect(entry).toMatchObject({ kind: 'feed', visibility: 'pending', addedBy: null })
    expect(await audited('outlet.feed_set')).toEqual([{ targetId: outletId, change: { host: 'news.example' } }])
    expect(
      adminOutletListSchema.parse((await call(OWNER, 'POST', '/admin/outlets/search', { feed: 'with' })).body).outlets
    ).toHaveLength(1)

    const taken = adminOutletSchema.parse((await call(OWNER, 'DELETE', `/admin/outlets/${outletId}/feed`)).body)
    expect(taken).toMatchObject({ feed: null, missing: 'removed' })
    expect(await audited('outlet.feed_remove')).toHaveLength(1)
  })

  it('queues the search of a feed an outlet has none of, refuses one whose feed answers, and keeps all of it from the others', async () => {
    const searches: unknown[] = []
    const send = queue.send.bind(queue)
    queue.send = (target, payload, options) => {
      if (target.name === libraryQueue.name) searches.push(payload)
      return send(target, payload, options)
    }
    expect(code(await call(VIEWER, 'POST', `/admin/outlets/${outletId}/feed/search`))).toBe('permission_missing')
    expect(
      feedSearchQueuedSchema.parse((await call(OWNER, 'POST', `/admin/outlets/${outletId}/feed/search`)).body)
    ).toEqual({
      queued: true
    })
    expect(searches).toEqual([{ task: 'find-feeds', entryId: outletId }])
    expect(await audited('outlet.feed_search')).toHaveLength(1)

    await call(OWNER, 'PUT', `/admin/outlets/${outletId}/feed`, { address: 'https://news.example/rss' })
    expect((await call(OWNER, 'POST', `/admin/outlets/${outletId}/feed/search`)).status).toBe(409)
    expect((await call(OWNER, 'POST', `/admin/outlets/${NONE}/feed/search`)).status).toBe(404)
  })
})
