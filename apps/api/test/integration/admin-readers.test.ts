import { randomUUID } from 'node:crypto'
import type { INestApplication } from '@nestjs/common'
import {
  type AdminReader,
  adminReaderListSchema,
  adminReaderSchema,
  auditListSchema,
  PERMISSION,
  type Permission,
  readerBotOptionListSchema,
  readerLinkListSchema,
  readerSettingsSchema,
  roleSchema,
  shownReaderLinkSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const NICKNAME = 'secretnick'
const NAME = 'Zinovia Tester'
const ID = (n: number): string => String(7_000_000_000 + n)
const AT = new Date('2026-12-20T10:00:00Z')

type Needs = 'view' | 'manage'

describe("the API's page of the readers in the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let MANAGER: SignedInUser
  let MANAGE_ONLY: SignedInUser
  let EMAILS: SignedInUser
  let ANN: SignedInUser
  let OWNER_BOT: string
  let OTHER_BOT: string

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
    return { status: response.status, body: await response.json().catch(() => null) }
  }

  async function grant(email: string, name: string, permissions: Permission[]): Promise<SignedInUser> {
    const admin = await signedInWithSecondFactor(url, cognito, email)
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${admin.id}/roles/${role.id}`)).status).toBe(200)
    return admin
  }

  const bot = (userId: string, name: string, language: string | null): Promise<string> => {
    const id = randomUUID()
    return database.bot
      .create({
        data: { id, userId, name, state: 'active', version: 1, language, createdAt: AT, updatedAt: AT }
      })
      .then(() => id)
  }

  const reader = (n: number, state: string, extra: Record<string, unknown> = {}): Promise<unknown> =>
    database.telegramReader.create({
      data: {
        telegramId: BigInt(ID(n)),
        nickname: NICKNAME,
        name: NAME,
        language: 'uk',
        state,
        stateAt: AT,
        joinedAt: new Date(AT.getTime() + n * 1000),
        ...extra
      }
    })

  const read = async (n: number): Promise<AdminReader | undefined> =>
    adminReaderListSchema
      .parse((await call(OWNER, 'POST', '/admin/readers/search', { search: ID(n) })).body)
      .readers.find((each) => each.telegramId === ID(n))

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_readers')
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
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    VIEWER = await grant('viewer@example.com', 'reader viewers', [PERMISSION.ReadersView])
    MANAGER = await grant('manager@example.com', 'reader managers', [PERMISSION.ReadersView, PERMISSION.ReadersManage])
    MANAGE_ONLY = await grant('manage-only@example.com', 'reader changers', [PERMISSION.ReadersManage])
    EMAILS = await grant('emails@example.com', 'reader and user viewers', [
      PERMISSION.ReadersView,
      PERMISSION.UsersView
    ])
    ANN = await signedIn(url, cognito, 'ann@example.com')
    OWNER_BOT = await bot(OWNER.id, 'The owner bot', 'uk')
    OTHER_BOT = await bot(ANN.id, "Ann's bot", 'en')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('holds every route by its permission: a table of who may and who may not', async () => {
    const link = shownReaderLinkSchema.parse(
      (await call(OWNER, 'POST', '/admin/readers/links', { language: 'uk' })).body
    )
    await reader(1, 'active')
    const id = ID(1)
    const routes: readonly [Needs, string, string, unknown?][] = [
      ['view', 'POST', '/admin/readers/search', {}],
      ['manage', 'GET', '/admin/readers/bots'],
      ['view', 'GET', '/admin/readers/links'],
      ['manage', 'POST', '/admin/readers/links', { language: 'en' }],
      ['manage', 'GET', `/admin/readers/links/${link.id}`],
      ['manage', 'DELETE', `/admin/readers/links/${randomUUID()}`],
      ['view', 'GET', '/admin/readers/settings'],
      ['manage', 'PUT', '/admin/readers/settings', { enabled: false, days: 30 }],
      ['manage', 'PUT', `/admin/readers/${id}/bots/${randomUUID()}`],
      ['manage', 'DELETE', `/admin/readers/${id}/bots/${randomUUID()}`],
      ['manage', 'POST', `/admin/readers/${id}/remove`],
      ['manage', 'POST', `/admin/readers/${id}/add-back`],
      ['manage', 'PUT', `/admin/readers/${id}/language`, { language: 'en' }],
      ['manage', 'DELETE', `/admin/readers/${ID(999)}`]
    ]
    for (const [needs, method, path, body] of routes) {
      const label = `${method} ${path.replace(/[0-9a-f-]{36}|\d{10}/g, ':id')}`
      // No one signed in, and a user who holds no role
      expect([label, (await call(null, method, path, body)).status]).toEqual([label, 401])
      expect([label, (await call(ANN, method, path, body)).status]).toEqual([label, 403])
      // A viewer reads and changes nothing; a manager does both
      const viewer = (await call(VIEWER, method, path, body)).status
      expect([label, viewer === 403]).toEqual([label, needs === 'manage'])
      expect([label, (await call(MANAGER, method, path, body)).status === 403]).toEqual([label, false])
      // Whoever may change may read too: a bot's page needs both
      expect([label, (await call(MANAGE_ONLY, method, path, body)).status === 403]).toEqual([label, false])
    }
    // The state of what was changed above stays sane: the link made by the table is cancelled by the owner below
    expect((await call(OWNER, 'DELETE', `/admin/readers/links/${link.id}`)).status).toBe(200)
  })

  it('lists the readers and the accounts that joined their own chat, filtered, a page at a time, with an email for those who may read users', async () => {
    await database.telegramReader.deleteMany()
    await reader(10, 'active')
    await reader(11, 'stopped')
    await reader(12, 'removed', { wantsBack: true })
    await database.readerBot.create({ data: { telegramId: BigInt(ID(10)), botId: OWNER_BOT, addedAt: AT } })
    // Ann joined her own chat and pressed Start by no invitation; she is no reader. Another reader's chat is joined to an account too
    await database.telegramChat.create({
      data: { userId: ANN.id, chatId: BigInt(ID(20)), name: 'Ann Chat', joinedAt: AT }
    })
    await reader(30, 'active', { language: 'ru' })
    await database.telegramChat.create({
      data: { userId: EMAILS.id, chatId: BigInt(ID(30)), name: 'Emails Chat', joinedAt: AT }
    })

    const all = adminReaderListSchema.parse((await call(VIEWER, 'POST', '/admin/readers/search', {})).body)
    expect(all.readers.map((each) => each.telegramId)).toEqual([ID(30), ID(12), ID(11), ID(10), ID(20)])
    const ann = all.readers.find((each) => each.telegramId === ID(20))
    expect(ann).toMatchObject({ state: 'none', nickname: null, account: { id: ANN.id } })
    // A viewer who may not read users sees no email; one who may does
    expect(ann?.account?.email).toBeNull()
    const withEmails = adminReaderListSchema.parse((await call(EMAILS, 'POST', '/admin/readers/search', {})).body)
    expect(withEmails.readers.find((each) => each.telegramId === ID(20))?.account?.email).toBe('ann@example.com')
    // An account's language wins over what the reader said
    expect(all.readers.find((each) => each.telegramId === ID(30))).toMatchObject({ languageOfAccount: true })
    expect(all.readers.find((each) => each.telegramId === ID(10))?.bots).toEqual([
      { id: OWNER_BOT, name: 'The owner bot', language: 'uk' }
    ])
    expect(all.readers.find((each) => each.telegramId === ID(12))).toMatchObject({ state: 'removed', wantsBack: true })

    const ids = async (filter: unknown): Promise<string[]> =>
      adminReaderListSchema
        .parse((await call(VIEWER, 'POST', '/admin/readers/search', filter)).body)
        .readers.map((each) => each.telegramId)
    expect(await ids({ state: 'stopped' })).toEqual([ID(11)])
    expect(await ids({ state: 'none' })).toEqual([ID(20)])
    expect(await ids({ account: 'with' })).toEqual([ID(30), ID(20)])
    expect(await ids({ account: 'without' })).toEqual([ID(12), ID(11), ID(10)])
    expect(await ids({ botId: OWNER_BOT })).toEqual([ID(10)])
    expect(await ids({ accountId: ANN.id })).toEqual([ID(20)])
    expect(await ids({ search: NICKNAME.slice(1, 5) })).toEqual([ID(30), ID(12), ID(11), ID(10)])
    expect(await ids({ search: ID(11) })).toEqual([ID(11)])
    expect(await ids({ search: 'ann@example.com' })).toEqual([])
    // A search for 100% matches nothing wider than itself
    expect(await ids({ search: '%' })).toEqual([])
    const emailSearch = adminReaderListSchema.parse(
      (await call(EMAILS, 'POST', '/admin/readers/search', { search: 'ann@example' })).body
    )
    expect(emailSearch.readers.map((each) => each.telegramId)).toEqual([ID(20)])

    // A page ends where the cursor says
    for (let n = 40; n < 62; n++) await reader(n, 'active')
    const first = adminReaderListSchema.parse((await call(VIEWER, 'POST', '/admin/readers/search', {})).body)
    expect(first.readers).toHaveLength(20)
    expect(first.next).not.toBeNull()
    const second = adminReaderListSchema.parse(
      (await call(VIEWER, 'POST', '/admin/readers/search', { after: first.next })).body
    )
    expect(second.next).toBeNull()
    expect(second.readers.length + first.readers.length).toBe(27)
    expect(new Set([...first.readers, ...second.readers].map((each) => each.telegramId)).size).toBe(27)
    await database.telegramReader.deleteMany({ where: { telegramId: { gte: BigInt(ID(40)) } } })
  })

  it('refuses an id that is no Telegram id before it reaches the store', async () => {
    const huge = '9999999999999999999'
    expect((await call(VIEWER, 'POST', '/admin/readers/search', { search: huge })).status).toBe(200)
    expect(
      (await call(VIEWER, 'POST', '/admin/readers/search', { after: { at: AT.toISOString(), id: huge } })).status
    ).toBe(400)
    expect((await call(OWNER, 'POST', `/admin/readers/${huge}/remove`)).status).toBe(404)
    expect((await call(OWNER, 'DELETE', `/admin/readers/${huge}`)).status).toBe(404)
    expect((await call(OWNER, 'DELETE', '/admin/readers/abc')).status).toBe(404)
    expect(
      (await call(VIEWER, 'POST', '/admin/readers/search', { after: { at: AT.toISOString(), id: 'abc' } })).status
    ).toBe(400)
  })

  it("lists only the admin's own bots to give readers to, and the language of their pages", async () => {
    const own = readerBotOptionListSchema.parse((await call(OWNER, 'GET', '/admin/readers/bots')).body)
    expect(own.bots).toEqual([{ id: OWNER_BOT, name: 'The owner bot', language: 'uk' }])
    expect(own.language).toBeDefined()
  })

  it('makes a link for an own bot or the service, shows it again with its two addresses, and cancels it, never writing the code in the log', async () => {
    const made = shownReaderLinkSchema.parse(
      (await call(OWNER, 'POST', '/admin/readers/links', { botId: OWNER_BOT, language: 'uk' })).body
    )
    expect(made).toMatchObject({
      botId: OWNER_BOT,
      botName: 'The owner bot',
      language: 'uk',
      botLanguage: 'uk',
      came: 0
    })
    expect(made.telegramUrl).toMatch(/^https:\/\/t\.me\/flow_test_bot\?start=[\w-]{43}$/)
    const code = made.telegramUrl.split('start=')[1] ?? ''
    expect(made.siteUrl).toBe(`https://flow.example/uk/invite/${code}`)
    // The list never carries the code
    const listed = (await call(VIEWER, 'GET', '/admin/readers/links')).body
    expect(JSON.stringify(listed)).not.toContain(code)
    expect(readerLinkListSchema.parse(listed).links.map((each) => each.id)).toContain(made.id)
    // Who made a link is told by name, and by email only to an admin who may read users
    expect(JSON.stringify(listed)).not.toContain('owner@example.com')
    expect(JSON.stringify((await call(EMAILS, 'GET', '/admin/readers/links')).body)).toContain('owner@example.com')
    const shown = shownReaderLinkSchema.parse((await call(MANAGER, 'GET', `/admin/readers/links/${made.id}`)).body)
    expect(shown.telegramUrl).toBe(made.telegramUrl)
    // A bot that is another admin's, or is not there, gets no link
    expect((await call(OWNER, 'POST', '/admin/readers/links', { botId: OTHER_BOT, language: 'en' })).status).toBe(404)
    expect((await call(OWNER, 'POST', '/admin/readers/links', { botId: randomUUID(), language: 'en' })).status).toBe(
      404
    )
    expect((await call(OWNER, 'POST', '/admin/readers/links', { language: 'xx' })).status).toBe(400)
    const forService = shownReaderLinkSchema.parse(
      (await call(MANAGER, 'POST', '/admin/readers/links', { language: 'pl' })).body
    )
    expect(forService).toMatchObject({ botId: null, botName: null, language: 'pl' })
    expect((await call(MANAGER, 'DELETE', `/admin/readers/links/${made.id}`)).status).toBe(200)
    expect((await call(MANAGER, 'DELETE', `/admin/readers/links/${made.id}`)).status).toBe(404)
    expect((await call(MANAGER, 'GET', `/admin/readers/links/${made.id}`)).status).toBe(404)

    const entries = auditListSchema.parse((await call(OWNER, 'POST', '/admin/audit/search', {})).body).entries
    const logged = JSON.stringify(entries)
    expect(logged).not.toContain(code)
    expect(logged).not.toContain(NICKNAME)
    expect(entries.filter((each) => each.action === 'reader_link.make').length).toBeGreaterThanOrEqual(2)
    expect(entries.find((each) => each.action === 'reader_link.cancel')?.target).toMatchObject({
      type: 'reader_link',
      id: made.id
    })
  })

  it('adds an active reader to an own bot only, takes them out, and refuses a person who stopped, was removed or is no reader', async () => {
    await database.telegramReader.deleteMany()
    await reader(1, 'active')
    await reader(2, 'stopped')
    await reader(3, 'removed')
    await database.telegramChat.deleteMany()
    await database.telegramChat.create({ data: { userId: ANN.id, chatId: BigInt(ID(4)), name: 'Ann', joinedAt: AT } })

    const added = adminReaderSchema.parse((await call(OWNER, 'PUT', `/admin/readers/${ID(1)}/bots/${OWNER_BOT}`)).body)
    expect(added.bots).toEqual([{ id: OWNER_BOT, name: 'The owner bot', language: 'uk' }])
    // Twice is once
    expect(
      adminReaderSchema.parse((await call(OWNER, 'PUT', `/admin/readers/${ID(1)}/bots/${OWNER_BOT}`)).body).bots
    ).toHaveLength(1)
    // Another admin's bot is not the owner's to give
    expect((await call(OWNER, 'PUT', `/admin/readers/${ID(1)}/bots/${OTHER_BOT}`)).status).toBe(404)
    for (const n of [2, 3, 4]) {
      const refused = await call(OWNER, 'PUT', `/admin/readers/${ID(n)}/bots/${OWNER_BOT}`)
      expect([n, refused.status, (refused.body as { code?: string }).code]).toEqual([n, 409, 'reader_not_active'])
    }
    expect((await call(OWNER, 'PUT', `/admin/readers/${ID(99)}/bots/${OWNER_BOT}`)).status).toBe(404)
    expect((await read(4))?.bots).toEqual([])
    // A bot of another admin: the owner alone takes a reader out of it
    await database.readerBot.create({ data: { telegramId: BigInt(ID(1)), botId: OTHER_BOT, addedAt: AT } })
    expect((await call(OWNER, 'DELETE', `/admin/readers/${ID(1)}/bots/${OTHER_BOT}`)).status).toBe(404)
    expect(await database.readerBot.count({ where: { telegramId: BigInt(ID(1)), botId: OTHER_BOT } })).toBe(1)
    await database.readerBot.deleteMany({ where: { botId: OTHER_BOT } })
    expect((await call(OWNER, 'DELETE', `/admin/readers/${ID(1)}/bots/${randomUUID()}`)).status).toBe(404)
    const taken = adminReaderSchema.parse(
      (await call(OWNER, 'DELETE', `/admin/readers/${ID(1)}/bots/${OWNER_BOT}`)).body
    )
    expect(taken.bots).toEqual([])
    expect((await call(OWNER, 'DELETE', `/admin/readers/${ID(99)}/bots/${OWNER_BOT}`)).status).toBe(404)
  })

  it('removes a reader, keeps their bots, and adds them back active at once, or stopped where they stopped while removed', async () => {
    await database.telegramReader.deleteMany()
    await reader(1, 'active')
    await reader(2, 'stopped')
    await database.readerBot.create({ data: { telegramId: BigInt(ID(1)), botId: OWNER_BOT, addedAt: AT } })

    const removed = adminReaderSchema.parse((await call(OWNER, 'POST', `/admin/readers/${ID(1)}/remove`)).body)
    expect(removed).toMatchObject({ state: 'removed', wantsBack: false, stoppedWhileRemoved: false })
    expect(removed.bots).toHaveLength(1)
    expect((await call(OWNER, 'POST', `/admin/readers/${ID(1)}/remove`)).status).toBe(200)
    expect((await call(OWNER, 'POST', `/admin/readers/${ID(1)}/add-back`)).status).toBe(200)
    expect(await read(1)).toMatchObject({ state: 'active', stoppedWhileRemoved: false })
    expect((await read(1))?.bots).toHaveLength(1)
    // A reader who is not removed is not added back, and a person who stopped by themselves cannot be brought back by an admin
    for (const n of [1, 2]) {
      const refused = await call(OWNER, 'POST', `/admin/readers/${ID(n)}/add-back`)
      expect([n, refused.status, (refused.body as { code?: string }).code]).toEqual([n, 409, 'reader_not_removed'])
    }
    // Removing a stopped reader keeps the stop: adding back makes them stopped, and the page offers the link
    await call(OWNER, 'POST', `/admin/readers/${ID(2)}/remove`)
    expect(await read(2)).toMatchObject({ state: 'removed', stoppedWhileRemoved: true })
    expect(adminReaderSchema.parse((await call(OWNER, 'POST', `/admin/readers/${ID(2)}/add-back`)).body)).toMatchObject(
      {
        state: 'stopped',
        stoppedWhileRemoved: false
      }
    )
    // A reader who stopped by themselves while they were removed: the same
    await reader(3, 'removed', { wantsBack: true, stoppedWhileRemoved: true })
    expect(adminReaderSchema.parse((await call(OWNER, 'POST', `/admin/readers/${ID(3)}/add-back`)).body)).toMatchObject(
      {
        state: 'stopped',
        wantsBack: false
      }
    )
    expect((await call(OWNER, 'POST', `/admin/readers/${ID(99)}/remove`)).status).toBe(404)
    expect((await call(OWNER, 'POST', `/admin/readers/${ID(99)}/add-back`)).status).toBe(404)
  })

  it("changes a reader's language, but not that of a reader with an account, and deletes a record", async () => {
    await database.telegramReader.deleteMany()
    await database.telegramChat.deleteMany()
    await reader(1, 'active')
    await reader(2, 'active')
    await database.telegramChat.create({ data: { userId: ANN.id, chatId: BigInt(ID(2)), name: 'Ann', joinedAt: AT } })
    expect(
      adminReaderSchema.parse((await call(OWNER, 'PUT', `/admin/readers/${ID(1)}/language`, { language: 'de' })).body)
        .language
    ).toBe('de')
    const refused = await call(OWNER, 'PUT', `/admin/readers/${ID(2)}/language`, { language: 'de' })
    expect([refused.status, (refused.body as { code?: string }).code]).toEqual([409, 'reader_has_account'])
    expect((await call(OWNER, 'PUT', `/admin/readers/${ID(1)}/language`, { language: 'xx' })).status).toBe(400)
    expect((await call(OWNER, 'PUT', `/admin/readers/${ID(99)}/language`, { language: 'de' })).status).toBe(404)

    await database.readerBot.create({ data: { telegramId: BigInt(ID(1)), botId: OWNER_BOT, addedAt: AT } })
    expect((await call(OWNER, 'DELETE', `/admin/readers/${ID(1)}`)).status).toBe(200)
    expect(await database.telegramReader.count({ where: { telegramId: BigInt(ID(1)) } })).toBe(0)
    expect(await database.readerBot.count({ where: { telegramId: BigInt(ID(1)) } })).toBe(0)
    expect((await call(OWNER, 'DELETE', `/admin/readers/${ID(1)}`)).status).toBe(404)
    // The reader with an account is deleted as a reader; the chat of the account stays
    expect((await call(OWNER, 'DELETE', `/admin/readers/${ID(2)}`)).status).toBe(200)
    expect(await database.telegramChat.count({ where: { chatId: BigInt(ID(2)) } })).toBe(1)
    expect((await read(2))?.state).toBe('none')
  })

  it('keeps the clean-up off until an admin turns it on, refuses days out of range, and logs the change', async () => {
    expect(readerSettingsSchema.parse((await call(VIEWER, 'GET', '/admin/readers/settings')).body)).toEqual({
      cleanup: { enabled: false, days: 30 }
    })
    for (const days of [0, 3651, 1.5]) {
      expect((await call(MANAGER, 'PUT', '/admin/readers/settings', { enabled: true, days })).status).toBe(400)
    }
    expect(
      readerSettingsSchema.parse(
        (await call(MANAGER, 'PUT', '/admin/readers/settings', { enabled: true, days: 14 })).body
      )
    ).toEqual({ cleanup: { enabled: true, days: 14 } })
    expect(readerSettingsSchema.parse((await call(VIEWER, 'GET', '/admin/readers/settings')).body).cleanup.days).toBe(
      14
    )
    const entries = auditListSchema.parse((await call(OWNER, 'POST', '/admin/audit/search', {})).body).entries
    expect(entries.find((each) => each.action === 'readers.cleanup')?.change).toEqual({ enabled: true, days: 14 })
    await call(MANAGER, 'PUT', '/admin/readers/settings', { enabled: false, days: 30 })
  })

  it('writes every change by Telegram id and never a nickname or a name', async () => {
    await database.telegramReader.deleteMany()
    await reader(77, 'active')
    await call(OWNER, 'PUT', `/admin/readers/${ID(77)}/bots/${OWNER_BOT}`)
    await call(OWNER, 'PUT', `/admin/readers/${ID(77)}/language`, { language: 'fr' })
    await call(OWNER, 'POST', `/admin/readers/${ID(77)}/remove`)
    await call(OWNER, 'POST', `/admin/readers/${ID(77)}/add-back`)
    await call(OWNER, 'DELETE', `/admin/readers/${ID(77)}/bots/${OWNER_BOT}`)
    await call(OWNER, 'DELETE', `/admin/readers/${ID(77)}`)
    const entries = auditListSchema
      .parse((await call(OWNER, 'POST', '/admin/audit/search', {})).body)
      .entries.filter((each) => each.target.type === 'reader' && each.target.id === ID(77))
    expect(entries.map((each) => each.action).sort()).toEqual(
      [
        'reader.add_back',
        'reader.bot_add',
        'reader.bot_take',
        'reader.delete',
        'reader.language',
        'reader.remove'
      ].sort()
    )
    for (const entry of entries) expect(entry.target.id).toBe(ID(77))
    const logged = JSON.stringify(entries)
    expect(logged).not.toContain(NICKNAME)
    expect(logged).not.toContain(NAME)
  })
})
