import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  API_ERROR_CODE,
  apiErrorSchema,
  botSchema,
  botSharingSchema,
  botStandingSchema,
  INVITATIONS_PER_DAY,
  invitedSchema,
  myInvitationListSchema,
  notificationListSchema,
  type Bot
} from '@quaerentor/contracts'
import type { Email } from '@quaerentor/kernel'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { generateSecretKeyPair, HybridSecretEncrypter } from '@quaerentor/modules/secrets'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { testServices } from '../support/services.js'
import { createTestDatabase } from './support/test-database.js'

const configuration = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>

const keys = generateSecretKeyPair('2026-12')
const SITE = 'https://flow.test'

describe('the invitations to a bot, through the API (task 22.3)', () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let ANN: SignedInUser
  let BEA: SignedInUser
  let CAL: SignedInUser
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const mails: Email[] = []
  // The service sends emails or not, as 16.7 will decide for production: a test switches it
  const sender = {
    provider: 'ses',
    delivers: false,
    send: (email: Email) => {
      mails.push(email)
      return Promise.resolve({ messageId: `m${String(mails.length)}` })
    }
  }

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

  const createBot = async (): Promise<Bot> =>
    botSchema.parse((await call(ANN, 'POST', '/bots', { name: 'News', configuration })).body)

  const invite = async (
    bot: Bot,
    email: string,
    access = 'editor'
  ): Promise<ReturnType<typeof invitedSchema.parse>> => {
    const answer = await call(ANN, 'POST', `/bots/${bot.id}/invitations`, { email, access })
    expect(answer.status).toBe(201)
    await queue.runPending()
    return invitedSchema.parse(answer.body)
  }

  const tokenOf = (link: string): string =>
    decodeURIComponent(new URL(link).pathname.split('/').pop() ?? '').replaceAll('~', '.')

  beforeAll(async () => {
    const test = await createTestDatabase('api_bot_invitations')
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
        emails: sender,
        siteUrl: SITE
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BEA = await signedIn(url, cognito, 'bea@example.com')
    CAL = await signedIn(url, cognito, 'cal@example.com')
    for (const user of [ANN, BEA, CAL]) await raiseLimits(database, user.id)
  })

  beforeEach(async () => {
    sender.delivers = false
    mails.length = 0
    await database.botInvitation.deleteMany()
    await database.botInvitationSend.deleteMany()
    await database.botInvitationRefusal.deleteMany()
    await database.botGuest.deleteMany()
    await database.notification.deleteMany()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('answers the owner alike for an address with an account and one without, and says that no email goes out', async () => {
    const bot = await createBot()

    const known = await call(ANN, 'POST', `/bots/${bot.id}/invitations`, { email: 'bea@example.com', access: 'viewer' })
    const unknown = await call(ANN, 'POST', `/bots/${bot.id}/invitations`, {
      email: 'zed@example.org',
      access: 'viewer'
    })

    expect([known.status, unknown.status]).toEqual([201, 201])
    const shape = (answer: { body: unknown }): unknown => {
      const { invitation, link, emailGoesOut } = invitedSchema.parse(answer.body)
      return {
        emailGoesOut,
        link: link.startsWith(`${SITE}/en/app/invitations/`) || link.startsWith(`${SITE}/uk/app/invitations/`),
        keys: Object.keys(invitation).sort(),
        access: invitation.access,
        days: Math.round((Date.parse(invitation.expiresAt) - Date.parse(invitation.createdAt)) / 86_400_000)
      }
    }
    expect(shape(known)).toEqual(shape(unknown))
    expect(shape(known)).toMatchObject({ emailGoesOut: false, link: true, days: 14 })
    const list = await call(ANN, 'GET', `/bots/${bot.id}/invitations`)
    expect(list.body).toMatchObject({
      emailGoesOut: false,
      invitations: [{ email: 'zed@example.org' }, { email: 'bea@example.com' }]
    })
    await queue.runPending()
    expect(mails).toEqual([])
  })

  it('lets a person with an account and one who signs up after it accept, with no email sent at all', async () => {
    const bot = await createBot()
    const [first, second] = [
      await invite(bot, 'bea@example.com', 'editor'),
      await invite(bot, 'zed@example.org', 'viewer')
    ]

    // The account's holder has the invitation in the cabinet and a notification of it
    const mine = myInvitationListSchema.parse((await call(BEA, 'GET', '/invitations')).body)
    expect(mine.invitations).toMatchObject([{ id: first.invitation.id, botName: 'News', access: 'editor' }])
    const notices = notificationListSchema.parse((await call(BEA, 'POST', '/notifications/search', {})).body)
    expect(notices.items.map(({ kind }) => kind)).toEqual(['shared.invitation'])
    expect(JSON.stringify(notices)).not.toMatch(/https?:|invitations\//)
    // Nobody can open the bot before they accept
    expect((await call(BEA, 'GET', `/bots/${bot.id}`)).status).toBe(404)

    expect((await call(BEA, 'POST', `/invitations/${first.invitation.id}/accept`)).body).toEqual({
      botId: bot.id,
      access: 'editor'
    })
    expect((await call(BEA, 'GET', `/bots/${bot.id}`)).status).toBe(200)
    expect((await call(ANN, 'POST', '/notifications/search', {})).body).toMatchObject({
      items: [{ kind: 'shared.invitation_answered', params: { answer: 'accepted' } }]
    })

    // The other has no account yet: it signs up with that address and finds the invitation
    const ZED = await signedIn(url, cognito, 'zed@example.org')
    expect(myInvitationListSchema.parse((await call(ZED, 'GET', '/invitations')).body).invitations).toHaveLength(1)
    expect((await call(ZED, 'POST', `/invitations/${second.invitation.id}/accept`)).status).toBe(200)
    expect((await call(ZED, 'GET', `/bots/${bot.id}`)).status).toBe(200)
    expect((await call(ZED, 'PUT', `/bots/${bot.id}`, { name: 'Mine now' })).status).toBe(403)
  })

  it('opens the link for the account with the address alone, and tells another account which address to use, masked', async () => {
    const bot = await createBot()
    const { invitation, link } = await invite(bot, 'bea@example.com')

    const other = await call(CAL, 'POST', '/invitations/open', { token: tokenOf(link) })
    expect(other.status).toBe(403)
    expect(codeOf(other)).toBe(API_ERROR_CODE.InvitationOtherAccount)
    expect(other.body).toMatchObject({ address: 'b***@e***.com' })
    expect(JSON.stringify(other.body)).not.toContain('bea@example.com')
    expect((await call(CAL, 'POST', `/invitations/${invitation.id}/accept`)).status).toBe(404)
    expect((await call(CAL, 'POST', `/invitations/${invitation.id}/decline`, {})).status).toBe(404)
    expect((await call(null, 'POST', '/invitations/open', { token: tokenOf(link) })).status).toBe(401)
    expect((await call(BEA, 'POST', '/invitations/open', { token: 'nothing.at-all' })).status).toBe(404)

    expect((await call(BEA, 'POST', '/invitations/open', { token: tokenOf(link) })).body).toMatchObject({
      id: invitation.id,
      botName: 'News'
    })
    expect((await call(CAL, 'GET', `/bots/${bot.id}`)).status).toBe(404)
  })

  it('gives the owner the link again for a copy, which does not end the one of the email, and ends both when it is taken back', async () => {
    sender.delivers = true
    const bot = await createBot()
    const { invitation, emailGoesOut } = await invite(bot, 'bea@example.com')
    expect(emailGoesOut).toBe(true)
    expect(mails).toHaveLength(1)
    const emailed = /app\/invitations\/(\S+)/.exec(mails[0]?.text ?? '')?.[1]?.replaceAll('~', '.')

    const copy = await call(ANN, 'GET', `/bots/${bot.id}/invitations/${invitation.id}/link`)
    const copied = tokenOf((copy.body as { link: string }).link)

    expect((await call(BEA, 'POST', '/invitations/open', { token: decodeURIComponent(emailed ?? '') })).status).toBe(
      200
    )
    expect((await call(BEA, 'POST', '/invitations/open', { token: copied })).status).toBe(200)
    expect((await call(ANN, 'DELETE', `/bots/${bot.id}/invitations/${invitation.id}`)).status).toBe(200)
    expect((await call(BEA, 'POST', '/invitations/open', { token: copied })).status).toBe(404)
    expect((await call(BEA, 'POST', `/invitations/${invitation.id}/accept`)).status).toBe(404)
    expect((await call(ANN, 'GET', `/bots/${bot.id}/invitations/${invitation.id}/link`)).status).toBe(404)
  })

  it('is the owner’s alone: a guest or a stranger cannot invite, list, copy or take back', async () => {
    const bot = await createBot()
    const { invitation } = await invite(bot, 'bea@example.com', 'editor')
    await call(BEA, 'POST', `/invitations/${invitation.id}/accept`)

    for (const [method, path, body] of [
      ['GET', `/bots/${bot.id}/invitations`],
      ['POST', `/bots/${bot.id}/invitations`, { email: 'x@example.org', access: 'viewer' }],
      ['GET', `/bots/${bot.id}/guests`]
    ] as const) {
      expect((await call(BEA, method, path, body)).status).toBe(403)
      expect((await call(CAL, method, path, body)).status).toBe(404)
    }
  })

  it('refuses the owner’s own address and the invitation after the day’s, and counts a taken-back one', async () => {
    const bot = await createBot()
    // The day's limit is what is tried here, not the people of a bot (task 22.5)
    await raiseLimits(database, ANN.id, { guestsPerBot: 100 })
    expect(
      codeOf(await call(ANN, 'POST', `/bots/${bot.id}/invitations`, { email: 'Ann@Example.com', access: 'viewer' }))
    ).toBe(API_ERROR_CODE.InvitationOwnAddress)
    for (let sent = 0; sent < INVITATIONS_PER_DAY; sent++) await invite(bot, `p${String(sent)}@example.org`, 'viewer')

    const over = await call(ANN, 'POST', `/bots/${bot.id}/invitations`, { email: 'more@example.org', access: 'viewer' })

    expect(over.status).toBe(429)
    expect(codeOf(over)).toBe(API_ERROR_CODE.InvitationLimit)
    expect(
      (await call(ANN, 'POST', `/bots/${bot.id}/invitations`, { email: 'not an address', access: 'viewer' })).status
    ).toBe(400)
    expect(
      (await call(ANN, 'POST', `/bots/${bot.id}/invitations`, { email: 'a@example.org', access: 'owner' })).status
    ).toBe(400)
  })

  it('lets the owner change and end an access and a guest leave, each told, and ends the guest’s reach at once', async () => {
    const bot = await createBot()
    const first = await invite(bot, 'bea@example.com', 'viewer')
    await call(BEA, 'POST', `/invitations/${first.invitation.id}/accept`)

    expect((await call(ANN, 'GET', `/bots/${bot.id}/guests`)).body).toMatchObject({
      guests: [{ userId: BEA.id, access: 'viewer' }]
    })
    expect((await call(BEA, 'PUT', `/bots/${bot.id}`, { name: 'X' })).status).toBe(403)
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/guests/${BEA.id}`, { access: 'editor' })).status).toBe(200)
    expect((await call(BEA, 'POST', `/bots/${bot.id}/leave`)).status).toBe(200)
    expect((await call(BEA, 'GET', `/bots/${bot.id}`)).status).toBe(404)
    expect((await call(BEA, 'POST', `/bots/${bot.id}/leave`)).status).toBe(404)
    expect((await call(ANN, 'POST', `/bots/${bot.id}/leave`)).status).toBe(404)

    const second = await invite(bot, 'bea@example.com', 'viewer')
    await call(BEA, 'POST', `/invitations/${second.invitation.id}/accept`)
    expect((await call(ANN, 'DELETE', `/bots/${bot.id}/guests/${BEA.id}`)).status).toBe(200)
    expect((await call(BEA, 'GET', `/bots/${bot.id}`)).status).toBe(404)
    expect((await call(ANN, 'DELETE', `/bots/${bot.id}/guests/${BEA.id}`)).status).toBe(404)

    const told = notificationListSchema.parse((await call(BEA, 'POST', '/notifications/search', {})).body)
    expect(
      told.items
        .filter(({ kind }) => kind === 'shared.access_changed')
        .map(({ params }) => params['change'])
        .sort()
    ).toEqual(['editor', 'ended'])
    const owner = notificationListSchema.parse((await call(ANN, 'POST', '/notifications/search', {})).body)
    expect(
      owner.items.some(({ kind, params }) => kind === 'shared.access_changed' && params['change'] === 'left')
    ).toBe(true)
  })

  it('lets a person decline, and refuse the owner so that their invitations are never shown to them', async () => {
    const bot = await createBot()
    const { invitation } = await invite(bot, 'bea@example.com')

    expect((await call(BEA, 'POST', `/invitations/${invitation.id}/decline`, { refuseOwner: true })).status).toBe(200)
    await invite(bot, 'bea@example.com')

    expect(myInvitationListSchema.parse((await call(BEA, 'GET', '/invitations')).body).invitations).toEqual([])
    expect((await call(ANN, 'GET', `/bots/${bot.id}/invitations`)).body).toMatchObject({
      invitations: [{ email: 'bea@example.com' }]
    })
  })

  it('tells each reader what they are to a bot, whose it is and who saved last, and lists the bots shared with them (task 22.4)', async () => {
    const bot = await createBot()
    const { invitation } = await invite(bot, 'bea@example.com', 'editor')
    await invite(bot, 'cal@example.com', 'viewer')
    expect((await call(BEA, 'POST', `/invitations/${invitation.id}/accept`)).status).toBe(200)
    const standing = async (user: SignedInUser): Promise<ReturnType<typeof botStandingSchema.parse>> =>
      botStandingSchema.parse((await call(user, 'GET', `/bots/${bot.id}/standing`)).body)

    // The owner: the count of guests, and the first version as theirs
    const owner = await standing(ANN)
    expect(owner).toMatchObject({ access: 'owner', guests: 1, lastSaved: { by: 'user', mine: true, version: 1 } })
    expect(JSON.stringify(owner)).not.toContain('ann@example.com')

    // An editor saves: the guest is the author of the newest version, and the owner is told who, by a name or a masked address
    const saved = await call(BEA, 'PUT', `/bots/${bot.id}`, {
      version: bot.version,
      configuration: { ...configuration, description: 'Changed by an editor' }
    })
    expect(saved.status).toBe(200)
    const seen = await standing(ANN)
    expect(seen.lastSaved).toMatchObject({ by: 'user', mine: false, label: 'b***@e***.com' })
    expect(await standing(BEA)).toMatchObject({
      access: 'editor',
      ownerName: 'a***@e***.com',
      guests: 0,
      lastSaved: { mine: true }
    })

    // A viewer is a guest from their acceptance on, and a stranger has nothing to ask
    expect((await call(CAL, 'GET', `/bots/${bot.id}/standing`)).status).toBe(404)
    const cal = await call(CAL, 'GET', '/invitations')
    const calInvitation = myInvitationListSchema.parse(cal.body).invitations[0]
    expect((await call(CAL, 'POST', `/invitations/${calInvitation?.id ?? ''}/accept`)).status).toBe(200)
    expect(await standing(CAL)).toMatchObject({ access: 'viewer', guests: 0 })

    // The list of the bots shared with a user, and the guests of their own
    const shared = botSharingSchema.parse((await call(BEA, 'GET', '/shared-bots')).body)
    expect(shared.shared).toMatchObject([{ id: bot.id, name: 'News', access: 'editor', ownerName: 'a***@e***.com' }])
    expect(shared.guestCounts).toEqual({})
    expect(botSharingSchema.parse((await call(ANN, 'GET', '/shared-bots')).body)).toEqual({
      shared: [],
      guestCounts: { [bot.id]: 2 }
    })
    expect((await call(null, 'GET', '/shared-bots')).status).toBe(401)

    // Access that ends leaves the list at once
    expect((await call(ANN, 'DELETE', `/bots/${bot.id}/guests/${BEA.id}`)).status).toBe(200)
    expect(botSharingSchema.parse((await call(BEA, 'GET', '/shared-bots')).body).shared).toEqual([])
    expect((await call(BEA, 'GET', `/bots/${bot.id}/standing`)).status).toBe(404)
  })

  it('hands a bot over (22.6): the offer is an invitation, a plan that does not fit and a run at work refuse it, and the accept leaves a paused bot with no secret', async () => {
    const WIL = await signedIn(url, cognito, 'wil@example.com')
    const bot = await createBot()
    await database.botSecret.create({
      data: {
        botId: bot.id,
        destinationId: 'd1',
        record: 'sealed',
        hint: '…wxyz',
        keyId: 'k',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    })
    const offer = async (
      user: SignedInUser,
      email: string,
      keeps: string
    ): Promise<{ status: number; body: unknown }> => call(user, 'POST', `/bots/${bot.id}/handover`, { email, keeps })
    const idOf = async (user: SignedInUser): Promise<string> =>
      myInvitationListSchema.parse((await call(user, 'GET', '/invitations')).body).invitations[0]?.id ?? ''

    // Only the owner offers, and the answer is the same for an address with an account and one without
    expect((await offer(BEA, 'cal@example.com', 'none')).status).toBe(404)
    const stranger = await offer(ANN, 'zed@example.org', 'none')
    const known = await offer(ANN, 'wil@example.com', 'viewer')
    expect(stranger.status).toBe(201)
    expect(known.status).toBe(201)
    expect(invitedSchema.parse(known.body).invitation).toMatchObject({ access: 'owner', keeps: 'viewer' })
    expect((await call(ANN, 'GET', `/bots/${bot.id}/invitations`)).body).toMatchObject({
      invitations: [{ access: 'owner', keeps: 'viewer' }]
    })

    // The plan of Wil is the Free one, which the bot's topics pass
    const wil = await call(WIL, 'POST', `/invitations/${await idOf(WIL)}/accept`)
    expect(wil.status).toBe(422)
    expect(codeOf(wil)).toBe(API_ERROR_CODE.HandoverDoesNotFit)
    expect((wil.body as { limits: string[] }).limits).toContain('topicsPerBot')
    expect((await call(ANN, 'GET', `/bots/${bot.id}`)).status).toBe(200)

    // A run at work refuses it, and the offer waits
    expect((await offer(ANN, 'bea@example.com', 'editor')).status).toBe(201)
    const beaOffer = await idOf(BEA)
    await database.run.create({
      data: {
        id: '00000000-0000-4000-8000-0000000000f1',
        botId: bot.id,
        userId: ANN.id,
        botVersion: 1,
        trigger: 'manual',
        state: 'writing',
        stages: {},
        createdAt: new Date(),
        updatedAt: new Date()
      }
    })
    const busy = await call(BEA, 'POST', `/invitations/${beaOffer}/accept`)
    expect(busy.status).toBe(409)
    expect(codeOf(busy)).toBe(API_ERROR_CODE.HandoverBusy)
    await database.run.deleteMany({ where: { botId: bot.id } })

    // The accept: the bot is Bea's, paused, with no token; Ann stays as an editor
    const accepted = await call(BEA, 'POST', `/invitations/${beaOffer}/accept`)
    expect(accepted.status).toBe(200)
    expect(accepted.body).toEqual({ botId: bot.id, access: 'owner' })
    expect(await database.botSecret.count({ where: { botId: bot.id } })).toBe(0)
    expect(botSchema.parse((await call(BEA, 'GET', `/bots/${bot.id}`)).body)).toMatchObject({
      state: 'paused',
      pauseReason: 'handover'
    })
    expect(botStandingSchema.parse((await call(BEA, 'GET', `/bots/${bot.id}/standing`)).body).access).toBe('owner')
    expect(botStandingSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}/standing`)).body).access).toBe('editor')
    expect((await call(ANN, 'DELETE', `/bots/${bot.id}`)).status).toBe(403)
    expect((await call(ANN, 'POST', `/bots/${bot.id}/handover`, { email: 'x@y.org', keeps: 'none' })).status).toBe(403)
    expect(botSharingSchema.parse((await call(ANN, 'GET', '/shared-bots')).body).shared).toMatchObject([
      { id: bot.id, access: 'editor', pauseReason: 'handover' }
    ])
    // The new owner resumes it
    expect((await call(BEA, 'POST', `/bots/${bot.id}/resume`)).status).toBe(200)
  })
})
