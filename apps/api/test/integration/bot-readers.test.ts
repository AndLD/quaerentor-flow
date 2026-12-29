import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  type Bot,
  botReadersSchema,
  testPostReadersSchema,
  botListSchema,
  botSchema,
  DIGEST_CHANNEL,
  PERMISSION,
  roleSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// What the page of a bot's channels reads of its readers (task 27.4): the bot's owner who holds `readers.manage` alone; everyone else is answered as for a
// bot that is not there, and no answer of the bot tells that it has readers.

const configuration = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown> & { destinations: Record<string, unknown>[] }

const NICKNAME = 'secretnick'
const NAME = 'Zinovia Tester'
const ID = (n: number): string => String(7_100_000_000 + n)
const AT = new Date('2026-12-20T10:00:00Z')

describe("the API's readers of a bot for its page of channels (task 27.4)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  let ADMIN: SignedInUser
  let OWNER: SignedInUser
  let PLAIN: SignedInUser
  let VIEWER: SignedInUser
  let EDITOR: SignedInUser
  let MANAGER: SignedInUser
  let STRANGER: SignedInUser
  /** A guest who is an admin holding `readers.manage` himself */
  let ADMIN_GUEST: SignedInUser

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

  async function admin(email: string, name: string): Promise<{ user: SignedInUser; role: string }> {
    const user = await signedInWithSecondFactor(url, cognito, email)
    const role = roleSchema.parse(
      (await call(ADMIN, 'POST', '/admin/roles', { name, permissions: [PERMISSION.ReadersManage] })).body
    )
    expect((await call(ADMIN, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
    return { user, role: role.id }
  }

  /** A bot made through the API, so that it has its version; its destinations are the digest with the owner's own chat off, which readers get posts through. */
  async function makeBot(user: SignedInUser, destinations?: unknown[]): Promise<Bot> {
    await raiseLimits(database, user.id)
    const [channel] = configuration.destinations
    const digest = { ...channel, id: 'digest', network: 'telegram-digest', channel: DIGEST_CHANNEL, mode: 'off' }
    const created = await call(user, 'POST', '/bots', {
      name: 'News',
      configuration: { ...configuration, destinations: destinations ?? [digest] }
    })
    if (created.status >= 300) throw new Error(created.text.slice(0, 300))
    return botSchema.parse(created.body)
  }

  const reader = (n: number, state: string, botId: string): Promise<unknown> =>
    database.telegramReader
      .create({
        data: {
          telegramId: BigInt(ID(n)),
          nickname: NICKNAME,
          name: NAME,
          language: 'uk',
          state,
          stateAt: AT,
          joinedAt: new Date(AT.getTime() + n * 1000)
        }
      })
      .then(() => database.readerBot.create({ data: { telegramId: BigInt(ID(n)), botId, addedAt: AT } }))

  const guest = (botId: string, userId: string, access: string): Promise<unknown> =>
    database.botGuest.create({ data: { botId, userId, access, createdAt: AT, updatedAt: AT } })

  beforeAll(async () => {
    const test = await createTestDatabase('api_bot_readers')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({
        database,
        identity: stubIdentity(cognito),
        serviceBotName: 'flow_test_bot',
        siteUrl: 'https://flow.example'
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    ADMIN = await signedInWithSecondFactor(url, cognito, 'admin@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('admin@example.com')).ok).toBe(true)
    const owner = await admin('owner@example.com', 'bot owners who hold readers')
    OWNER = owner.user
    ADMIN_GUEST = (await admin('guest-admin@example.com', 'guest admins who hold readers')).user
    PLAIN = await signedIn(url, cognito, 'plain@example.com')
    VIEWER = await signedIn(url, cognito, 'viewer@example.com')
    EDITOR = await signedIn(url, cognito, 'editor@example.com')
    MANAGER = await signedIn(url, cognito, 'manager@example.com')
    STRANGER = await signedIn(url, cognito, 'stranger@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('answers the owner who holds the permission with the readers of the bot, the working links of the bot and no email', async () => {
    const bot = await makeBot(OWNER)
    const other = await makeBot(OWNER)
    await reader(1, 'active', bot.id)
    await reader(2, 'removed', bot.id)
    await reader(3, 'active', other.id)
    // A link for this bot, one for another bot, one for the service, and a cancelled one: only the first is the card's
    const link = (botId?: string, language = 'uk'): Promise<{ id: string }> =>
      call(OWNER, 'POST', '/admin/readers/links', { ...(botId !== undefined && { botId }), language }).then(
        (made) => made.body as { id: string }
      )
    const working = await link(bot.id)
    await link(other.id)
    await link()
    const cancelled = await link(bot.id, 'en')
    expect((await call(OWNER, 'DELETE', `/admin/readers/links/${cancelled.id}`)).status).toBe(200)

    const answer = await call(OWNER, 'GET', `/bots/${bot.id}/readers`)
    expect(answer.status).toBe(200)
    const card = botReadersSchema.parse(answer.body)
    expect(card.readers.map((each) => [each.telegramId, each.state])).toEqual([
      [ID(2), 'removed'],
      [ID(1), 'active']
    ])
    expect(card).toMatchObject({ more: false, language: expect.any(String) as unknown })
    expect(card.links).toEqual([{ id: working.id, language: 'uk' }])
    expect(card.readers.every((each) => each.account === null)).toBe(true)
  })

  it('answers no one else: a guest of any access, an owner without the permission, a stranger and the signed out are told of no bot or of nothing', async () => {
    const bot = await makeBot(OWNER)
    await reader(10, 'active', bot.id)
    await guest(bot.id, VIEWER.id, 'viewer')
    await guest(bot.id, EDITOR.id, 'editor')
    await guest(bot.id, MANAGER.id, 'manager')
    await guest(bot.id, ADMIN_GUEST.id, 'manager')
    const asked = (user: SignedInUser | null): Promise<{ status: number; text: string }> =>
      call(user, 'GET', `/bots/${bot.id}/readers`)

    for (const user of [VIEWER, EDITOR, MANAGER, ADMIN_GUEST, STRANGER]) {
      const answer = await asked(user)
      expect([user.id, answer.status]).toEqual([user.id, 404])
      expect(answer.text).not.toContain(NICKNAME)
    }
    expect((await asked(null)).status).toBe(401)

    // An owner who holds no permission gets the same answer as for a bot that is not there
    const plain = await makeBot(PLAIN)
    await reader(11, 'active', plain.id)
    const refused = await call(PLAIN, 'GET', `/bots/${plain.id}/readers`)
    const missing = await call(PLAIN, 'GET', `/bots/${randomUUID()}/readers`)
    expect([refused.status, refused.text]).toEqual([missing.status, missing.text])
    expect(refused.status).toBe(404)
    expect(refused.text).not.toContain(NICKNAME)
  })

  it('shows the bot itself as it was: no answer of the bot, its list or its guests tells that it has readers', async () => {
    const bot = await makeBot(OWNER)
    await reader(20, 'active', bot.id)
    await guest(bot.id, VIEWER.id, 'viewer')
    await guest(bot.id, MANAGER.id, 'manager')
    for (const user of [OWNER, VIEWER, MANAGER]) {
      for (const path of [`/bots/${bot.id}`, `/bots/${bot.id}/standing`, '/bots', '/shared-bots']) {
        const answer = await call(user, 'GET', path)
        expect([path, answer.text.includes(NICKNAME), answer.text.includes('"readers"')]).toEqual([path, false, false])
      }
    }
  })

  it('tells a guest nothing by the next run, and reads nothing for a session that has no second factor', async () => {
    const bot = await makeBot(OWNER)
    await reader(60, 'active', bot.id)
    await guest(bot.id, VIEWER.id, 'viewer')
    const next = async (user: SignedInUser): Promise<string | null> =>
      botSchema.parse((await call(user, 'GET', `/bots/${bot.id}`)).body).nextRunAt ?? null
    // The owner has a next run, since the readers get the posts; the guest sees none, with or without readers
    expect(await next(OWNER)).not.toBeNull()
    expect(await next(VIEWER)).toBeNull()
    // The admin area asks for the authenticator's challenge of the session, and so does the card
    const plain = await signedIn(url, cognito, 'no-second-factor@example.com')
    const role = roleSchema.parse(
      (
        await call(ADMIN, 'POST', '/admin/roles', {
          name: 'readers without a factor',
          permissions: [PERMISSION.ReadersManage]
        })
      ).body
    )
    expect((await call(ADMIN, 'PUT', `/admin/admins/${plain.id}/roles/${role.id}`)).status).toBe(200)
    const own = await makeBot(plain)
    expect((await call(plain, 'GET', `/bots/${own.id}/readers`)).status).toBe(404)
    expect((await call(plain, 'POST', '/admin/readers/search', {})).status).toBe(403)
  })

  it('lets only the owner who holds the permission change the readers of a bot, whatever a guest holds', async () => {
    const bot = await makeBot(OWNER)
    await database.telegramReader.create({
      data: { telegramId: BigInt(ID(30)), name: NAME, language: 'uk', state: 'active', stateAt: AT, joinedAt: AT }
    })
    await guest(bot.id, ADMIN_GUEST.id, 'manager')
    // A manager of the bot who holds readers.manage as an admin is not its owner
    expect((await call(ADMIN_GUEST, 'PUT', `/admin/readers/${ID(30)}/bots/${bot.id}`)).status).toBe(404)
    expect((await call(ADMIN_GUEST, 'DELETE', `/admin/readers/${ID(30)}/bots/${bot.id}`)).status).toBe(404)
    // A plain user holds no permission of the admin area at all
    expect((await call(PLAIN, 'PUT', `/admin/readers/${ID(30)}/bots/${bot.id}`)).status).toBe(403)
    expect(await database.readerBot.count({ where: { botId: bot.id } })).toBe(0)
    // The owner adds and takes out
    expect((await call(OWNER, 'PUT', `/admin/readers/${ID(30)}/bots/${bot.id}`)).status).toBe(200)
    expect(botReadersSchema.parse((await call(OWNER, 'GET', `/bots/${bot.id}/readers`)).body).readers).toHaveLength(1)
    expect((await call(OWNER, 'DELETE', `/admin/readers/${ID(30)}/bots/${bot.id}`)).status).toBe(200)
    expect(botReadersSchema.parse((await call(OWNER, 'GET', `/bots/${bot.id}/readers`)).body).readers).toHaveLength(0)
  })

  it('follows the permission: the owner who loses it is answered as for a bot that is not there, and has it back', async () => {
    const owner = await admin('loses@example.com', 'owners who lose readers')
    const bot = await makeBot(owner.user)
    await reader(40, 'active', bot.id)
    expect((await call(owner.user, 'GET', `/bots/${bot.id}/readers`)).status).toBe(200)
    expect((await call(ADMIN, 'DELETE', `/admin/admins/${owner.user.id}/roles/${owner.role}`)).status).toBe(200)
    expect((await call(owner.user, 'GET', `/bots/${bot.id}/readers`)).status).toBe(404)
    expect((await call(ADMIN, 'PUT', `/admin/admins/${owner.user.id}/roles/${owner.role}`)).status).toBe(200)
    expect((await call(owner.user, 'GET', `/bots/${bot.id}/readers`)).status).toBe(200)
  })

  it('shows the next run of a bot whose own chat is off while its readers get the posts, and none when it has none', async () => {
    const bot = await makeBot(OWNER)
    const nextOf = async (): Promise<[string | null, string | null]> => {
      const read = botSchema.parse((await call(OWNER, 'GET', `/bots/${bot.id}`)).body)
      const listed = botListSchema.parse((await call(OWNER, 'GET', '/bots')).body).bots.find(({ id }) => id === bot.id)
      return [read.nextRunAt ?? null, listed?.nextRunAt ?? null]
    }
    // No reader, and the only destination is off: the bot does not run, and says none
    expect(await nextOf()).toEqual([null, null])
    await reader(50, 'active', bot.id)
    const [read, listed] = await nextOf()
    expect(read).not.toBeNull()
    expect(listed).toBe(read)
    // A reader who stopped is no one to write to
    await database.telegramReader.update({ where: { telegramId: BigInt(ID(50)) }, data: { state: 'stopped' } })
    expect(await nextOf()).toEqual([null, null])
    await database.telegramReader.update({ where: { telegramId: BigInt(ID(50)) }, data: { state: 'active' } })
    // The permission taken away: the readers get nothing, so the bot does not run for them
    const lost = await admin('lost-next@example.com', 'owners who lose the next run')
    const second = await makeBot(lost.user)
    await reader(51, 'active', second.id)
    const shown = async (): Promise<unknown> =>
      botSchema.parse((await call(lost.user, 'GET', `/bots/${second.id}`)).body).nextRunAt ?? null
    expect(await shown()).not.toBeNull()
    expect((await call(ADMIN, 'DELETE', `/admin/admins/${lost.user.id}/roles/${lost.role}`)).status).toBe(200)
    expect(await shown()).toBeNull()
  })

  describe('the number of readers a test post of the digest reaches (I-238)', () => {
    const testDigest = (mode: string): unknown[] => {
      const [channel] = configuration.destinations
      return [{ ...channel, id: 'digest', network: 'telegram-digest', channel: DIGEST_CHANNEL, mode }]
    }
    const count = async (user: SignedInUser | null, botId: string, destination = 'digest'): Promise<unknown> => {
      const answer = await call(user, 'GET', `/bots/${botId}/destinations/${destination}/test-post`)
      return answer.status === 200 ? testPostReadersSchema.parse(answer.body).readers : answer.status
    }

    it('tells whoever may press the button how many readers get it, never who, and none for a reader who stopped or was taken out', async () => {
      const bot = await makeBot(OWNER, testDigest('test'))
      await reader(70, 'active', bot.id)
      await reader(71, 'active', bot.id)
      await reader(72, 'stopped', bot.id)
      await reader(73, 'removed', bot.id)
      await guest(bot.id, EDITOR.id, 'editor')
      await guest(bot.id, MANAGER.id, 'manager')
      await guest(bot.id, VIEWER.id, 'viewer')

      expect(await count(OWNER, bot.id)).toBe(2)
      expect(await count(EDITOR, bot.id)).toBe(2)
      expect(await count(MANAGER, bot.id)).toBe(2)
      const answer = await call(EDITOR, 'GET', `/bots/${bot.id}/destinations/digest/test-post`)
      expect(answer.text).not.toContain(NICKNAME)
      expect(answer.text).not.toContain(ID(70))
      // A viewer may not press the button, and a stranger and the signed out are told of no bot
      expect(await count(VIEWER, bot.id)).toBeGreaterThanOrEqual(403)
      expect(await count(STRANGER, bot.id)).toBe(404)
      expect(await count(null, bot.id)).toBe(401)
    })

    it('tells none where the post would reach none: the digest is live, off or not the one asked for, or the owner has not the permission', async () => {
      const live = await makeBot(OWNER, testDigest('live'))
      await reader(80, 'active', live.id)
      const off = await makeBot(OWNER, testDigest('off'))
      await reader(81, 'active', off.id)
      const testing = await makeBot(OWNER, testDigest('test'))
      await reader(82, 'active', testing.id)
      const plain = await makeBot(PLAIN, testDigest('test'))
      await reader(83, 'active', plain.id)

      expect(await count(OWNER, live.id)).toBe(0)
      expect(await count(OWNER, off.id)).toBe(0)
      expect(await count(OWNER, testing.id, 'another')).toBe(0)
      expect(await count(PLAIN, plain.id)).toBe(0)
      expect(await count(OWNER, testing.id)).toBe(1)
    })
  })
})
