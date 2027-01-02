import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  adminGuestEndedSchema,
  adminGuestListSchema,
  adminSharedBotListSchema,
  API_ERROR_CODE,
  apiErrorSchema,
  AUDIT_ACTION,
  auditListSchema,
  botGuestListSchema,
  botSchema,
  invitedSchema,
  notificationListSchema,
  PERMISSION,
  roleSchema,
  sharedBotNoticesSchema,
  type Bot
} from '@quaerentor/contracts'
import { NOTIFICATION_KIND, type Notifier } from '@quaerentor/kernel'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import { BOT_INVITATIONS, GUEST_ROOM, type GuestRoom } from '@quaerentor/modules/bot-invitations'
import type { Database } from '@quaerentor/modules/database'
import { NOTIFIER } from '@quaerentor/modules/nest'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { generateSecretKeyPair, HybridSecretEncrypter } from '@quaerentor/modules/secrets'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { testServices } from '../support/services.js'
import { createTestDatabase } from './support/test-database.js'

// Sharing through the rest of the service (task 22.5): the people of a bot by plan, a smaller plan and back, what an editor is told, and the admin's pages.

const configuration = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>

const keys = generateSecretKeyPair('2026-12')

describe('sharing through the rest of the service, through the API (task 22.5)', () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let WATCHER: SignedInUser
  let ANN: SignedInUser
  let BEA: SignedInUser
  let CAL: SignedInUser
  let bot: Bot
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const sender = { provider: 'ses', delivers: false, send: () => Promise.resolve({ messageId: 'm' }) }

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
    const text = await response.text()
    return { status: response.status, body: text === '' ? null : (JSON.parse(text) as unknown) }
  }

  const codeOf = (answer: { body: unknown }): string | undefined => {
    const parsed = apiErrorSchema.safeParse(answer.body)
    return parsed.success ? parsed.data.code : undefined
  }

  /** The owner's guests limit: an admin's number, or the plan's own (1 on Free) when none. */
  const guestLimit = (number: number | null): Promise<unknown> =>
    database.userLimitOverride.update({ where: { userId: ANN.id }, data: { guestsPerBot: number } })

  const invite = async (email: string, access = 'viewer'): Promise<string> => {
    const answer = await call(ANN, 'POST', `/bots/${bot.id}/invitations`, { email, access })
    expect(answer.status).toBe(201)
    await queue.runPending()
    return invitedSchema.parse(answer.body).invitation.id
  }

  const noticesOf = async (user: SignedInUser): Promise<ReturnType<typeof notificationListSchema.parse>['items']> =>
    notificationListSchema.parse((await call(user, 'POST', '/notifications/search', {})).body).items

  beforeAll(async () => {
    const test = await createTestDatabase('api_guests_across_service')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({
        database,
        identity: stubIdentity(cognito),
        encrypter: new HybridSecretEncrypter(keys.publicKey),
        queue,
        emails: sender
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    WATCHER = await signedInWithSecondFactor(url, cognito, 'watcher@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    const role = roleSchema.parse(
      (
        await call(OWNER, 'POST', '/admin/roles', {
          name: 'watchers',
          permissions: [PERMISSION.BotsView, PERMISSION.UsersView]
        })
      ).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${WATCHER.id}/roles/${role.id}`)).status).toBe(200)
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BEA = await signedIn(url, cognito, 'bea@example.com')
    CAL = await signedIn(url, cognito, 'cal@example.com')
    for (const user of [ANN, BEA, CAL]) await raiseLimits(database, user.id)
    bot = botSchema.parse((await call(ANN, 'POST', '/bots', { name: 'News', configuration })).body)
  })

  beforeEach(async () => {
    await database.botInvitation.deleteMany()
    await database.botInvitationSend.deleteMany()
    await database.botGuest.deleteMany()
    await database.notification.deleteMany()
    await guestLimit(null)
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('shares a bot with one person on the Free plan, counts the invitation that waits, and says why it refuses', async () => {
    await invite('bea@example.com')

    const over = await call(ANN, 'POST', `/bots/${bot.id}/invitations`, {
      email: 'nobody@example.org',
      access: 'viewer'
    })

    expect(over.status).toBe(422)
    expect(codeOf(over)).toBe(API_ERROR_CODE.GuestsLimit)
    // The same for an address with an account
    const also = await call(ANN, 'POST', `/bots/${bot.id}/invitations`, { email: 'cal@example.com', access: 'viewer' })
    expect([also.status, codeOf(also)]).toEqual([422, API_ERROR_CODE.GuestsLimit])
    await guestLimit(2)
    expect(
      (await call(ANN, 'POST', `/bots/${bot.id}/invitations`, { email: 'cal@example.com', access: 'viewer' })).status
    ).toBe(201)
  })

  it('holds at the accept: the person is refused, the owner is told nothing, and the invitation waits for room', async () => {
    await guestLimit(2)
    const bea = await invite('bea@example.com')
    const cal = await invite('cal@example.com')
    await guestLimit(null)
    await database.notification.deleteMany()

    expect((await call(BEA, 'POST', `/invitations/${bea}/accept`)).status).toBe(200)
    const refused = await call(CAL, 'POST', `/invitations/${cal}/accept`)

    expect([refused.status, codeOf(refused)]).toEqual([422, API_ERROR_CODE.GuestsLimit])
    // Only Bea's answer reaches the owner: Cal's refusal would show that the address has an account
    expect((await noticesOf(ANN)).map(({ kind }) => kind)).toEqual([NOTIFICATION_KIND.BotInvitationAnswered])
    expect((await call(CAL, 'GET', '/invitations')).body).toMatchObject({ invitations: [{ id: cal }] })
  })

  it('lets the guests above a smaller limit rest, tells them, and brings the access back with the limit', async () => {
    await guestLimit(2)
    const bea = await invite('bea@example.com', 'editor')
    expect((await call(BEA, 'POST', `/invitations/${bea}/accept`)).status).toBe(200)
    const cal = await invite('cal@example.com', 'viewer')
    expect((await call(CAL, 'POST', `/invitations/${cal}/accept`)).status).toBe(200)
    await database.botGuest.update({
      where: { botId_userId: { botId: bot.id, userId: CAL.id } },
      data: { createdAt: new Date(Date.now() + 60_000) }
    })
    const room = app.get<GuestRoom>(GUEST_ROOM, { strict: false })

    await guestLimit(null)
    expect(await room.applyTo(ANN.id)).toBe(1)

    // The oldest keeps the access, the other finds the bot not there, with no reason
    expect((await call(BEA, 'GET', `/bots/${bot.id}`)).status).toBe(200)
    const gone = await call(CAL, 'GET', `/bots/${bot.id}`)
    expect(gone.status).toBe(404)
    expect(JSON.stringify(gone.body)).not.toMatch(/plan|limit|rest/i)
    expect(
      botGuestListSchema
        .parse((await call(ANN, 'GET', `/bots/${bot.id}/guests`)).body)
        .guests.map(({ userId, resting }) => [userId, resting])
    ).toEqual([
      [BEA.id, false],
      [CAL.id, true]
    ])
    expect((await noticesOf(CAL)).filter(({ kind }) => kind === NOTIFICATION_KIND.BotAccessChanged)).toMatchObject([
      { params: { change: 'resting', botId: bot.id } }
    ])

    await guestLimit(2)
    expect(await room.applyTo(ANN.id)).toBe(1)
    expect((await call(CAL, 'GET', `/bots/${bot.id}`)).status).toBe(200)
    expect((await noticesOf(CAL)).map(({ params }) => params['change'])).toContain('restored')
  })

  describe('what an editor is told of a bot shared with them', () => {
    beforeEach(async () => {
      await guestLimit(2)
      await call(BEA, 'POST', `/invitations/${await invite('bea@example.com', 'editor')}/accept`)
      await call(CAL, 'POST', `/invitations/${await invite('cal@example.com', 'viewer')}/accept`)
      await database.notification.deleteMany()
    })

    it('is off at first, lists the bots the person is an editor of, and is switched by them alone', async () => {
      expect(sharedBotNoticesSchema.parse((await call(BEA, 'GET', '/notifications/shared-bots')).body).bots).toEqual([
        { botId: bot.id, botName: 'News', trouble: false }
      ])
      // A viewer, the owner and a stranger have none
      for (const other of [CAL, ANN]) {
        expect((await call(other, 'GET', '/notifications/shared-bots')).body).toEqual({ bots: [] })
        expect((await call(other, 'PUT', `/notifications/shared-bots/${bot.id}`, { trouble: true })).status).toBe(404)
      }
      expect((await call(BEA, 'PUT', '/notifications/shared-bots/not-an-id', { trouble: true })).status).toBe(404)

      expect((await call(BEA, 'PUT', `/notifications/shared-bots/${bot.id}`, { trouble: true })).body).toEqual({
        botId: bot.id,
        botName: 'News',
        trouble: true
      })
      expect((await call(BEA, 'GET', '/notifications/shared-bots')).body).toMatchObject({ bots: [{ trouble: true }] })
    })

    it('tells the editor what goes wrong with the bot, as its owner is, with no reason and nothing of the keys, and a viewer nothing', async () => {
      const notifier = app.get<Notifier>(NOTIFIER, { strict: false })
      const fail = (kind: string, key: string): Promise<void> =>
        notifier.tell(ANN.id, {
          kind: kind as never,
          params: { botId: bot.id, botName: 'News', reason: 'the key AIza-secret was refused' },
          key
        })

      await fail(NOTIFICATION_KIND.RunFailed, 'run.failed:before')
      expect(await noticesOf(BEA)).toEqual([])

      await call(BEA, 'PUT', `/notifications/shared-bots/${bot.id}`, { trouble: true })
      await fail(NOTIFICATION_KIND.RunFailed, 'run.failed:after')
      await fail(NOTIFICATION_KIND.ApiKeyFailing, 'api_key.failing:after')

      const editor = await noticesOf(BEA)
      expect(editor.map(({ kind }) => kind)).toEqual(['run.failed'])
      expect(JSON.stringify(editor)).not.toContain('AIza')
      expect((await noticesOf(ANN)).map(({ kind }) => kind).sort()).toEqual([
        'api_key.failing',
        'run.failed',
        'run.failed'
      ])
      expect(await noticesOf(CAL)).toEqual([])
      // An editor who becomes a viewer is told nothing, and the wish is off again when they are an editor anew
      await call(ANN, 'PUT', `/bots/${bot.id}/guests/${BEA.id}`, { access: 'viewer' })
      await call(ANN, 'PUT', `/bots/${bot.id}/guests/${BEA.id}`, { access: 'editor' })
      expect((await call(BEA, 'GET', '/notifications/shared-bots')).body).toMatchObject({ bots: [{ trouble: false }] })
    })
  })

  describe('in the admin area', () => {
    beforeEach(async () => {
      await guestLimit(2)
      await call(BEA, 'POST', `/invitations/${await invite('bea@example.com', 'editor')}/accept`)
      await database.notification.deleteMany()
    })

    it('shows the guests of a bot and the bots shared with a user, to the one who may see them', async () => {
      const guests = adminGuestListSchema.parse((await call(OWNER, 'GET', `/admin/bots/${bot.id}/guests`)).body)
      expect(guests.guests).toMatchObject([
        { userId: BEA.id, email: 'bea@example.com', access: 'editor', resting: false }
      ])
      const shared = adminSharedBotListSchema.parse(
        (await call(OWNER, 'GET', `/admin/users/${BEA.id}/shared-bots`)).body
      )
      expect(shared.bots).toMatchObject([{ botId: bot.id, botName: 'News', ownerId: ANN.id, access: 'editor' }])

      expect((await call(WATCHER, 'GET', `/admin/bots/${bot.id}/guests`)).status).toBe(200)
      expect((await call(WATCHER, 'GET', `/admin/users/${BEA.id}/shared-bots`)).status).toBe(200)
      expect((await call(BEA, 'GET', `/admin/bots/${bot.id}/guests`)).status).toBe(403)
      expect((await call(OWNER, 'GET', '/admin/bots/not-an-id/guests')).status).toBe(404)
      expect((await call(OWNER, 'GET', `/admin/users/${bot.id}/shared-bots`)).status).toBe(404)
    })

    it('ends an access as the owner would, tells the guest, and keeps the entry in the audit log; a watcher may not', async () => {
      expect((await call(WATCHER, 'DELETE', `/admin/bots/${bot.id}/guests/${BEA.id}`)).status).toBe(403)
      expect((await call(BEA, 'GET', `/bots/${bot.id}`)).status).toBe(200)

      const ended = await call(OWNER, 'DELETE', `/admin/bots/${bot.id}/guests/${BEA.id}`)

      expect(adminGuestEndedSchema.parse(ended.body)).toEqual({ ended: true })
      expect((await call(BEA, 'GET', `/bots/${bot.id}`)).status).toBe(404)
      expect((await noticesOf(BEA)).map(({ params }) => params['change'])).toEqual(['ended'])
      expect((await call(OWNER, 'DELETE', `/admin/bots/${bot.id}/guests/${BEA.id}`)).status).toBe(404)
      const entries = auditListSchema.parse(
        (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.BotGuestEnd })).body
      ).entries
      expect(entries).toMatchObject([{ action: AUDIT_ACTION.BotGuestEnd, target: { type: 'bot', id: bot.id } }])
    })
  })

  it('leaves the invitation module wired for the admin: the service that ends an access is the one the owner uses', () => {
    expect(app.get(BOT_INVITATIONS, { strict: false })).toBeDefined()
  })
})
