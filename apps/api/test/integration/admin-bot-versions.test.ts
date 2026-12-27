import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  adminBotSourcesSchema,
  adminBotVersionDetailSchema,
  adminBotVersionPageSchema,
  apiErrorSchema,
  botVersionDetailSchema,
  botVersionPageSchema,
  PERMISSION,
  roleSchema,
  VERSION_MAKER
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import { BOT_HISTORY, type BotHistory } from '@quaerentor/modules/bots'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// The history of a bot's versions in the admin area (I-205): who may read it, who made each version, and what is never shown to an admin or to the user.
// The user's routes are closed for now (I-222), so what the user would be shown is read from the history that those routes answer from: the privacy that it
// keeps holds the day they are opened.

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
const PRIVATE_FEED = 'https://private-feed.example/secret-section/rss.xml'

describe("the API's history of a bot's versions in the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let BLIND: SignedInUser
  let NO_FACTOR: SignedInUser
  let ANN: SignedInUser
  let botId: string
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()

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

  /** What the user's routes would answer with the history open (`BOT_HISTORY_FOR_USERS`): the page, or the version when one is named. */
  async function userReads(version?: number): Promise<{ body: unknown; text: string }> {
    const history = app.get<BotHistory>(BOT_HISTORY)
    const body =
      version === undefined ? await history.page(ANN.id, botId) : await history.detail(ANN.id, botId, version)
    return { body, text: JSON.stringify(body) }
  }

  const code = (answer: { body: unknown }): string => apiErrorSchema.parse(answer.body).code

  async function grant(user: SignedInUser, name: string, permissions: string[]): Promise<void> {
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_bot_versions')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    BLIND = await signedInWithSecondFactor(url, cognito, 'blind@example.com')
    NO_FACTOR = await signedIn(url, cognito, 'nofactor@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    await grant(VIEWER, 'bot watchers', [PERMISSION.BotsView])
    await grant(BLIND, 'user watchers', [PERMISSION.UsersView, PERMISSION.RunsView])
    await grant(NO_FACTOR, 'bot watchers without a factor', [PERMISSION.BotsView])
    ANN = await signedIn(url, cognito, 'ann@example.com')
    botId = ((await call(ANN, 'POST', '/bots', { name: 'News', configuration })).body as { id: string }).id
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('is read by an admin who may see bots, with the second factor, and by nobody else', async () => {
    const page = adminBotVersionPageSchema.parse(
      (await call(VIEWER, 'POST', `/admin/bots/${botId}/versions/search`, {})).body
    )
    expect(page.versions.map(({ version }) => version)).toEqual([1])
    expect((await call(VIEWER, 'GET', `/admin/bots/${botId}/versions/1`)).status).toBe(200)
    expect((await call(OWNER, 'GET', `/admin/bots/${botId}/versions/1`)).status).toBe(200)

    for (const [who, expected] of [
      [BLIND, 403],
      [NO_FACTOR, 403],
      [ANN, 403],
      [null, 401]
    ] as const) {
      expect((await call(who, 'POST', `/admin/bots/${botId}/versions/search`, {})).status).toBe(expected)
      expect((await call(who, 'GET', `/admin/bots/${botId}/versions/1`)).status).toBe(expected)
    }
    expect(code(await call(BLIND, 'GET', `/admin/bots/${botId}/versions/1`))).toBe('permission_missing')
  })

  it('has nothing for a bot, a version or a number that is not there', async () => {
    expect((await call(VIEWER, 'POST', `/admin/bots/${NONE}/versions/search`, {})).status).toBe(404)
    expect((await call(VIEWER, 'POST', '/admin/bots/not-an-id/versions/search', {})).status).toBe(404)
    for (const version of ['2', '0', '-1', 'x', '2147483648', '99999999999']) {
      expect([version, (await call(VIEWER, 'GET', `/admin/bots/${botId}/versions/${version}`)).status]).toEqual([
        version,
        404
      ])
    }
    expect((await call(VIEWER, 'POST', `/admin/bots/${botId}/versions/search`, { after: 0 })).status).toBe(400)
  })

  it("names the admin who made a version in the admin area, and never to the bot's user", async () => {
    const sources = adminBotSourcesSchema.parse((await call(VIEWER, 'GET', `/admin/bots/${botId}/sources`)).body)
    const source = sources.sources[0]
    expect(source).toBeDefined()
    expect(
      (
        await call(OWNER, 'PUT', `/admin/bots/${botId}/sources/${source?.id ?? ''}`, {
          enabled: !(source?.enabled ?? true)
        })
      ).status
    ).toBe(200)

    const page = adminBotVersionPageSchema.parse(
      (await call(VIEWER, 'POST', `/admin/bots/${botId}/versions/search`, {})).body
    )
    expect(page.versions.map(({ version, maker }) => [version, maker])).toEqual([
      [2, VERSION_MAKER.Admin],
      [1, VERSION_MAKER.Unknown]
    ])
    expect(page.versions[0]?.admin).toEqual({ id: OWNER.id, email: 'owner@example.com' })
    expect(page.versions[1]?.admin).toBeNull()
    const detail = adminBotVersionDetailSchema.parse(
      (await call(VIEWER, 'GET', `/admin/bots/${botId}/versions/2`)).body
    )
    expect(detail.admin).toEqual({ id: OWNER.id, email: 'owner@example.com' })

    // The user reads "an admin" and no more: the same table without the field, and nothing that names the admin
    const own = await userReads()
    expect(botVersionPageSchema.parse(own.body).versions[0]?.maker).toBe(VERSION_MAKER.Admin)
    const ownDetail = await userReads(2)
    expect(botVersionDetailSchema.parse(ownDetail.body).maker).toBe(VERSION_MAKER.Admin)
    for (const answer of [own, ownDetail]) {
      expect(answer.text).not.toContain('owner@example.com')
      expect(answer.text).not.toContain(OWNER.id)
      expect(answer.text).not.toContain('"admin":')
    }
  })

  it("keeps a version of the user's own and an admin's apart in the table", async () => {
    const own = (await call(ANN, 'GET', `/bots/${botId}`)).body as { version: number; configuration: object }
    expect(
      (
        await call(ANN, 'PUT', `/bots/${botId}`, {
          version: own.version,
          configuration: { ...own.configuration, itemLimit: 7 }
        })
      ).status
    ).toBe(200)
    const page = adminBotVersionPageSchema.parse(
      (await call(VIEWER, 'POST', `/admin/bots/${botId}/versions/search`, {})).body
    )
    expect(page.versions.map(({ version, maker, admin }) => [version, maker, admin === null])).toEqual([
      [3, VERSION_MAKER.User, true],
      [2, VERSION_MAKER.Admin, false],
      [1, VERSION_MAKER.Unknown, true]
    ])
  })

  it('does not show an admin the address of a source that its user keeps private, and shows the user their own', async () => {
    expect(
      (
        await call(ANN, 'POST', `/bots/${botId}/sources`, {
          kind: 'feed',
          address: PRIVATE_FEED,
          name: 'A private feed',
          private: true
        })
      ).status
    ).toBe(200)
    const page = adminBotVersionPageSchema.parse(
      (await call(VIEWER, 'POST', `/admin/bots/${botId}/versions/search`, {})).body
    )
    const added = page.versions[0]
    expect(added?.maker).toBe(VERSION_MAKER.User)

    const seen = await call(VIEWER, 'GET', `/admin/bots/${botId}/versions/${String(added?.version)}`)
    const detail = adminBotVersionDetailSchema.parse(seen.body)
    const items = detail.changes.flatMap(({ added: lines, removed }) => [...lines, ...removed])
    const sites = [...detail.sites.added, ...detail.sites.removed]
    expect([
      ...items.filter((item) => item.private === true),
      ...sites.filter(({ private: isPrivate }) => isPrivate)
    ]).not.toEqual([])
    for (const hidden of [
      ...items.filter((item) => item.private === true).map(({ value }) => value),
      ...sites.filter(({ private: isPrivate }) => isPrivate).map(({ address }) => address)
    ]) {
      expect(hidden).toBe('')
    }
    expect(seen.text).not.toContain('private-feed.example')
    expect(seen.text).not.toContain('secret-section')

    const ownDetail = await userReads(added?.version)
    expect(ownDetail.text).toContain('private-feed.example')
  })

  it('hides the address of a source that its user made private afterwards, in every version that names it', async () => {
    const open = 'https://made-private-later.example/feed/rss.xml'
    expect(
      (
        await call(ANN, 'POST', `/bots/${botId}/sources`, {
          kind: 'feed',
          address: open,
          name: 'Open feed',
          private: false
        })
      ).status
    ).toBe(200)
    const before = adminBotVersionPageSchema.parse(
      (await call(VIEWER, 'POST', `/admin/bots/${botId}/versions/search`, {})).body
    )
    const addedIn = before.versions[0]?.version
    expect((await call(VIEWER, 'GET', `/admin/bots/${botId}/versions/${String(addedIn)}`)).text).toContain(
      'made-private-later.example'
    )

    expect(
      (await call(ANN, 'POST', `/bots/${botId}/sources/marks`, { kind: 'feed', address: open, private: true })).status
    ).toBe(200)

    const marked = adminBotVersionPageSchema.parse(
      (await call(VIEWER, 'POST', `/admin/bots/${botId}/versions/search`, {})).body
    )
    for (const { version } of marked.versions.slice(0, 2)) {
      const seen = await call(VIEWER, 'GET', `/admin/bots/${botId}/versions/${String(version)}`)
      expect(seen.text).not.toContain('made-private-later.example')
    }
    expect((await userReads(addedIn)).text).toContain('made-private-later.example')
  })
  it('hides the address of a feed that was private in some version and is removed in a later one, in every version that names it', async () => {
    const was = 'https://was-private-then-removed.example/inner/rss.xml'
    const never = 'https://never-private-feed.example/open/rss.xml'
    const bodyOf = (address: string, isPrivate: boolean): object => ({
      kind: 'feed',
      address,
      name: 'A feed',
      private: isPrivate
    })
    expect((await call(ANN, 'POST', `/bots/${botId}/sources`, bodyOf(never, false))).status).toBe(200)
    expect((await call(ANN, 'POST', `/bots/${botId}/sources`, bodyOf(was, false))).status).toBe(200)
    expect(
      (await call(ANN, 'POST', `/bots/${botId}/sources/marks`, { kind: 'feed', address: was, private: true })).status
    ).toBe(200)
    expect((await call(ANN, 'POST', `/bots/${botId}/sources/removals`, { kind: 'feed', address: was })).status).toBe(
      200
    )

    const page = await call(VIEWER, 'POST', `/admin/bots/${botId}/versions/search`, {})
    const numbers = adminBotVersionPageSchema.parse(page.body).versions.map(({ version }) => version)
    const seen = [page.text]
    for (const version of numbers) {
      seen.push((await call(VIEWER, 'GET', `/admin/bots/${botId}/versions/${String(version)}`)).text)
    }
    for (const text of seen) {
      expect(text).not.toContain('was-private-then-removed.example')
      expect(text).not.toContain('/inner/')
    }
    expect(seen.some((text) => text.includes('never-private-feed.example'))).toBe(true)
    const ownTexts: string[] = []
    for (const version of numbers) {
      ownTexts.push((await userReads(version)).text)
    }
    expect(ownTexts.some((text) => text.includes('was-private-then-removed.example'))).toBe(true)
  })
})
