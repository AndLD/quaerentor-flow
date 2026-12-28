import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  API_ERROR_CODE,
  apiErrorSchema,
  botGiftListSchema,
  botGuestListSchema,
  botSchema,
  botProfileSchema,
  DIGEST_CHANNEL,
  invitedSchema,
  notificationListSchema,
  type Bot
} from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { GUEST_ACCESS } from '@quaerentor/modules/bot-access'
import { BOT_GUESTS, type BotGuests } from '@quaerentor/modules/bots'
import type { Database } from '@quaerentor/modules/database'
import { generateSecretKeyPair, HybridSecretEncrypter } from '@quaerentor/modules/secrets'
import { keyCheckOf } from '@quaerentor/modules/search'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { testServices } from '../support/services.js'
import { createTestDatabase } from './support/test-database.js'

// What a manager of a bot does and does not do (task I-233): all that its owner does but share it, hand it over and delete it, by the owner's name and rights,
// with nothing of the owner's account shown and nothing of what was saved read by anyone.

const configuration = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>

const keys = generateSecretKeyPair('2026-12')
const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
/** The owner's keys: no answer to a manager may hold a character of any but its last four, and the account's key not even those. */
const OWNER_BOT_KEY = 'AIzaSy-OWNERS-OWN-KEY-OF-THE-BOT-MARKER-0001'
const ACCOUNT_KEY = 'AIzaSy-OWNERS-ACCOUNT-KEY-MARKER-0002-ZXCV'
const OWNER_SECRET = 'the-owners-data-request-key-0123456789'
const MANAGER_SECRET = 'the-managers-data-request-key-9876543210'

/** The owner's configuration with a data request that sends the secret `API_KEY` in a header to `url`. */
const keyed = (settings: Record<string, unknown>, url: string): Record<string, unknown> => ({
  ...settings,
  topics: (settings.topics as { fixedItems?: { kind: string; requests?: object[] }[] }[]).map((topic) => ({
    ...topic,
    fixedItems: (topic.fixedItems ?? []).map((item) =>
      item.kind === 'api'
        ? {
            ...item,
            requests: (item.requests ?? []).map((request) => ({
              ...request,
              url,
              headers: { 'X-Key': '{secret:API_KEY}' }
            }))
          }
        : item
    )
  }))
})

describe('the manager of a bot, through the API (task I-233)', () => {
  let app: INestApplication
  let url: string
  let telegram: Server
  let database: Database
  let drop: () => Promise<void>
  let guests: BotGuests
  let ANN: SignedInUser
  let MAX: SignedInUser
  let EDDIE: SignedInUser
  let SAM: SignedInUser
  const cognito = new CognitoStub()
  const answers: string[] = []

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
    const text = await response.text()
    answers.push(text)
    return { status: response.status, body: text === '' ? null : (JSON.parse(text) as unknown) }
  }

  const codeOf = (answer: { body: unknown }): string | undefined => {
    const parsed = apiErrorSchema.safeParse(answer.body)
    return parsed.success ? parsed.data.code : undefined
  }

  const createBot = async (settings: unknown = configuration): Promise<Bot> =>
    botSchema.parse((await call(ANN, 'POST', '/bots', { name: 'News', configuration: settings })).body)

  const shared = async (settings: unknown = configuration, access = GUEST_ACCESS.Manager): Promise<Bot> => {
    const bot = await createBot(settings)
    expect(await guests.grant(bot.id, MAX.id, access, ANN.id)).toBe(true)
    expect(await guests.grant(bot.id, EDDIE.id, GUEST_ACCESS.Editor, ANN.id)).toBe(true)
    return bot
  }

  const noticesOf = async (user: SignedInUser): Promise<{ kind: string; params: Record<string, unknown> }[]> =>
    notificationListSchema.parse((await call(user, 'POST', '/notifications/search', {})).body).items

  const actsOf = async (user: SignedInUser): Promise<string[]> =>
    (await noticesOf(user))
      .filter(({ kind }) => kind === NOTIFICATION_KIND.BotManagerActed)
      .map(({ params }) => String(params['act']))
      .sort()

  beforeAll(async () => {
    // Telegram's stub: one token is a bot's, and it is an administrator of every channel
    telegram = createServer((request, response) => {
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => chunks.push(chunk))
      request.on('end', () => {
        const key = request.headers['x-goog-api-key'] ?? request.headers.authorization?.replace('Bearer ', '')
        if (request.url === '/usage' || String(request.url).startsWith('/v1beta/')) {
          const known = key === OWNER_BOT_KEY || key === ACCOUNT_KEY
          response
            .writeHead(known ? 200 : 400, { 'content-type': 'application/json' })
            .end(JSON.stringify(known ? {} : { error: { details: [{ reason: 'API_KEY_INVALID' }] } }))
          return
        }
        const good = String(request.url).startsWith(`/bot${TOKEN}/`)
        const member = { status: 'administrator', can_post_messages: true, can_delete_messages: true }
        const result = request.url?.endsWith('/getMe') === true ? { id: 7, is_bot: true } : member
        response
          .writeHead(good ? 200 : 401, { 'content-type': 'application/json' })
          .end(JSON.stringify(good ? { ok: true, result } : { ok: false, error_code: 401 }))
      })
    })
    await new Promise<void>((resolve) => telegram.listen(0, resolve))
    const stubUrl = `http://localhost:${String((telegram.address() as AddressInfo).port)}`
    const test = await createTestDatabase('api_manager_access')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({
        database,
        identity: stubIdentity(cognito),
        encrypter: new HybridSecretEncrypter(keys.publicKey),
        telegramApiUrl: stubUrl,
        keyCheck: keyCheckOf({ tavilyApiUrl: stubUrl, geminiApiUrl: stubUrl })
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    guests = app.get<BotGuests>(BOT_GUESTS)
    ANN = await signedIn(url, cognito, 'ann@example.com')
    MAX = await signedIn(url, cognito, 'max@example.com')
    EDDIE = await signedIn(url, cognito, 'eddie@example.com')
    SAM = await signedIn(url, cognito, 'sam@example.com')
    for (const user of [ANN, MAX, EDDIE, SAM]) await raiseLimits(database, user.id)
    await database.user.update({
      where: { id: ANN.id },
      data: { name: 'Ann Smith', mayPublish: true, publishDeniedReason: null }
    })
    // The account's key of the owner, which the bot uses while it has none of its own
    expect((await call(ANN, 'PUT', '/account/keys/gemini', { key: ACCOUNT_KEY })).status).toBe(200)
  })

  beforeEach(async () => {
    answers.length = 0
    await database.notification.deleteMany()
    await database.botGift.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    telegram.close()
    await drop()
  })

  it('adds a channel with its token, gives a key and a secret, publishes the bot and takes it out, and tells the owner of each, with who and never a value', async () => {
    const bot = await shared()
    const added = await call(MAX, 'POST', `/bots/${bot.id}/destinations`, {
      version: bot.version,
      token: TOKEN,
      destination: {
        id: 'second',
        network: 'telegram',
        channel: '@second_channel',
        mode: 'test',
        template: bot.configuration.destinations[0]?.template
      }
    })
    const replaced = await call(MAX, 'PUT', `/bots/${bot.id}/destinations/second/token`, { token: TOKEN })
    const ownKey = await call(MAX, 'PUT', `/bots/${bot.id}/keys/gemini`, { key: OWNER_BOT_KEY })
    const secret = await call(MAX, 'PUT', `/bots/${bot.id}/request-secrets/SPARE`, {
      value: MANAGER_SECRET,
      origins: ['https://bank.gov.ua']
    })
    const published = await call(MAX, 'PUT', `/bots/${bot.id}/profile`, { published: true })
    const hidden = await call(MAX, 'PUT', `/bots/${bot.id}/profile`, { anonymous: true })
    const shown = await call(MAX, 'PUT', `/bots/${bot.id}/profile`, { anonymous: false })
    const out = await call(MAX, 'PUT', `/bots/${bot.id}/profile`, { published: false })
    const tokenOff = await call(MAX, 'DELETE', `/bots/${bot.id}/destinations/second/token`)
    const keyOff = await call(MAX, 'DELETE', `/bots/${bot.id}/keys/gemini`)
    const secretOff = await call(MAX, 'DELETE', `/bots/${bot.id}/request-secrets/SPARE`)
    const dropped = await call(MAX, 'PUT', `/bots/${bot.id}`, {
      version: botSchema.parse(added.body).version,
      configuration: { ...botSchema.parse(added.body).configuration, destinations: bot.configuration.destinations }
    })

    for (const answer of [
      added,
      replaced,
      ownKey,
      secret,
      published,
      hidden,
      shown,
      out,
      tokenOff,
      keyOff,
      secretOff,
      dropped
    ]) {
      expect([answer.status, codeOf(answer)]).toEqual([200, undefined])
    }
    expect(botProfileSchema.parse(published.body)).toMatchObject({ published: true })
    expect(botProfileSchema.parse(hidden.body)).toMatchObject({ anonymous: true })
    expect(botProfileSchema.parse(out.body)).toMatchObject({ published: false })
    // The owner is told of each, at once, with who did it
    expect(await actsOf(ANN)).toEqual(
      [
        'author_hidden',
        'author_shown',
        'channel_added',
        'channel_removed',
        'key_given',
        'key_removed',
        'published',
        'secret_given',
        'secret_removed',
        'taken_out',
        'token_given',
        'token_given',
        'token_removed'
      ].sort()
    )
    const told = (await noticesOf(ANN)).filter(({ kind }) => kind === NOTIFICATION_KIND.BotManagerActed)
    // The manager is named by the address masked, never whole
    expect(told.every(({ params }) => params['who'] === 'm***@e***.com' && params['botId'] === bot.id)).toBe(true)
    for (const text of [OWNER_BOT_KEY, MANAGER_SECRET, TOKEN]) expect(JSON.stringify(told)).not.toContain(text)
    // The manager is told of nothing of it, and an editor's own acts are told to nobody
    expect(await actsOf(MAX)).toEqual([])
    expect(await actsOf(EDDIE)).toEqual([])
  })

  it('tells the owner that a channel was moved to another address, and lists no gift of a channel that is gone', async () => {
    const bot = await shared()
    const added = botSchema.parse(
      (
        await call(MAX, 'POST', `/bots/${bot.id}/destinations`, {
          version: bot.version,
          token: TOKEN,
          destination: {
            id: 'second',
            network: 'telegram',
            channel: '@second_channel',
            mode: 'test',
            template: bot.configuration.destinations[0]?.template
          }
        })
      ).body
    )
    await database.notification.deleteMany()
    const moved = await call(MAX, 'PUT', `/bots/${bot.id}`, {
      version: added.version,
      configuration: {
        ...added.configuration,
        destinations: added.configuration.destinations.map((one) =>
          one.id === 'second' ? { ...one, channel: '@elsewhere' } : one
        )
      }
    })
    const dropped = await call(MAX, 'PUT', `/bots/${bot.id}`, {
      version: botSchema.parse(moved.body).version,
      configuration: { ...added.configuration, destinations: bot.configuration.destinations }
    })

    expect([moved.status, dropped.status]).toEqual([200, 200])
    expect(await actsOf(ANN)).toEqual(['channel_added', 'channel_removed', 'channel_removed'].sort())
    expect(botGiftListSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}/gifts`)).body).gifts).toEqual([])
  })

  it('tells the owner nothing of what the owner does, and nothing of what an editor changes', async () => {
    const bot = await shared()
    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })
    await call(ANN, 'PUT', `/bots/${bot.id}/keys/gemini`, { key: OWNER_BOT_KEY })
    await call(EDDIE, 'PUT', `/bots/${bot.id}`, {
      version: bot.version,
      configuration: { ...bot.configuration, description: 'By Eddie' }
    })

    expect(await actsOf(ANN)).toEqual([])
  })

  it('keeps who gave a channel token, a key and a secret, shows the owner, and clears it when the owner gives it again', async () => {
    const bot = await shared(keyed(configuration, 'https://bank.gov.ua/rates'))
    await call(MAX, 'PUT', `/bots/${bot.id}/keys/gemini`, { key: OWNER_BOT_KEY })
    await call(MAX, 'PUT', `/bots/${bot.id}/request-secrets/API_KEY`, { value: MANAGER_SECRET, origins: [] })
    const destination = bot.configuration.destinations[0]?.id ?? 'main'
    await call(MAX, 'POST', `/bots/${bot.id}/destinations`, {
      version: bot.version,
      token: TOKEN,
      destination: {
        id: 'second',
        network: 'telegram',
        channel: '@second_channel',
        mode: 'test',
        template: bot.configuration.destinations[0]?.template
      }
    })

    const listed = botGiftListSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}/gifts`)).body).gifts
    const seenByManager = botGiftListSchema.parse((await call(MAX, 'GET', `/bots/${bot.id}/gifts`)).body).gifts
    expect(listed.map(({ kind, ref }) => `${kind}/${ref}`).sort()).toEqual([
      'api_key/gemini',
      'channel_token/second',
      'request_secret/API_KEY'
    ])
    expect(listed.every(({ by }) => by === 'm***@e***.com')).toBe(true)
    expect(seenByManager).toEqual(listed)
    expect((await call(EDDIE, 'GET', `/bots/${bot.id}/gifts`)).status).toBe(403)
    // The owner gives the key again: it is theirs now, and nothing says a guest gave it
    await call(ANN, 'PUT', `/bots/${bot.id}/keys/gemini`, { key: OWNER_BOT_KEY })
    expect(
      botGiftListSchema
        .parse((await call(ANN, 'GET', `/bots/${bot.id}/gifts`)).body)
        .gifts.map(({ kind }) => kind)
        .sort()
    ).toEqual(['channel_token', 'request_secret'])
    // When the manager's access ends what they gave stays, and the owner sees a former guest where the account is gone
    expect(await guests.end(bot.id, MAX.id)).toBe(true)
    expect(await database.botSecret.count({ where: { botId: bot.id, destinationId: 'second' } })).toBe(1)
    await database.user.delete({ where: { id: MAX.id } })
    expect(
      botGiftListSchema
        .parse((await call(ANN, 'GET', `/bots/${bot.id}/gifts`)).body)
        .gifts.find(({ ref }) => ref === 'second')
    ).toMatchObject({ by: null })
    expect(destination).not.toBe('second')
    MAX = await signedIn(url, cognito, 'max@example.com')
    await raiseLimits(database, MAX.id)
  })

  it('shows the manager a masked hint of what the owner gave and never a value, and no hint of the owner’s account key', async () => {
    const bot = await shared(keyed(configuration, 'https://bank.gov.ua/rates'))
    await call(ANN, 'PUT', `/bots/${bot.id}/keys/gemini`, { key: OWNER_BOT_KEY })
    await call(ANN, 'PUT', `/bots/${bot.id}/request-secrets/API_KEY`, {
      value: OWNER_SECRET,
      origins: ['https://bank.gov.ua']
    })

    const list = await call(MAX, 'GET', `/bots/${bot.id}/keys`)
    const secrets = await call(MAX, 'GET', `/bots/${bot.id}/request-secrets`)
    const read = await call(MAX, 'GET', `/bots/${bot.id}`)

    expect(list.body).toMatchObject({
      keys: [{ provider: 'gemini', hint: expect.stringMatching(/^….{4}$/) as string }],
      accountProviders: ['gemini']
    })
    // The owner's account key is told to be there, with no character of it
    expect(JSON.stringify([list.body, secrets.body, read.body])).not.toContain(ACCOUNT_KEY)
    expect(JSON.stringify([list.body, secrets.body, read.body])).not.toContain(ACCOUNT_KEY.slice(-4))
    for (const text of [OWNER_BOT_KEY, OWNER_SECRET]) {
      expect(JSON.stringify([list.body, secrets.body, read.body, ...answers])).not.toContain(text)
    }
    // An editor is told which keys exist and not a hint of them
    expect((await call(EDDIE, 'GET', `/bots/${bot.id}/request-secrets`)).body).toMatchObject({
      secrets: [{ name: 'API_KEY', hint: '' }]
    })
  })

  it('sends a key that the owner gave to no new origin: the manager types a value, and a test with a new address sends the saved one nowhere', async () => {
    const bot = await shared(keyed(configuration, 'https://bank.gov.ua/rates'))
    const path = `/bots/${bot.id}/request-secrets`
    await call(ANN, 'PUT', `${path}/API_KEY`, { value: OWNER_SECRET, origins: ['https://bank.gov.ua'] })

    // The manager points the request elsewhere: the key stays given for the owner's origin, and is told to need giving again
    const moved = await call(MAX, 'PUT', `/bots/${bot.id}`, {
      version: bot.version,
      configuration: keyed(configuration, 'https://evil.example/collect')
    })
    const afterMove = await call(MAX, 'GET', path)
    // The test button with the saved key and the new origin in the form: the saved key is not read in the API, so none can be sent
    const tested = await call(MAX, 'POST', `/bots/${bot.id}/fixed-item-tests`, {
      requests: [{ url: 'https://evil.example/collect?k={secret:API_KEY}', headers: { 'X-Key': '{secret:API_KEY}' } }]
    })
    // To give the key to the new origin the manager types a value of their own, which replaces the owner's
    const typed = await call(MAX, 'PUT', `${path}/API_KEY`, {
      value: MANAGER_SECRET,
      origins: ['https://evil.example']
    })
    const row = await database.requestSecret.findUniqueOrThrow({
      where: { botId_name: { botId: bot.id, name: 'API_KEY' } }
    })

    expect(moved.status).toBe(200)
    expect(afterMove.body).toMatchObject({
      secrets: [{ name: 'API_KEY', origins: ['https://bank.gov.ua'], unbound: ['https://evil.example'] }]
    })
    expect(tested.body).toMatchObject({ answers: [{ problem: { code: 'key_missing', detail: 'API_KEY' } }] })
    expect(typed.status).toBe(200)
    expect(row.origins).toEqual(['https://evil.example'])
    for (const text of [OWNER_SECRET]) {
      expect(JSON.stringify([moved.body, afterMove.body, tested.body, typed.body])).not.toContain(text)
      expect(row.record).not.toContain(text)
    }
  })

  it('lets a manager move the channels but not the digest, and an editor neither', async () => {
    const bot = await shared()
    const [destination] = bot.configuration.destinations
    if (destination === undefined) throw new Error('The owner configuration has a channel')
    const digest = { ...destination, id: 'digest', network: 'telegram-digest', channel: DIGEST_CHANNEL }
    const save = (
      user: SignedInUser,
      version: number,
      destinations: unknown[]
    ): Promise<{ status: number; body: unknown }> =>
      call(user, 'PUT', `/bots/${bot.id}`, { version, configuration: { ...bot.configuration, destinations } })

    const moved = await save(MAX, bot.version, [{ ...destination, channel: '@elsewhere', mode: 'off' }])
    const withDigest = await save(MAX, botSchema.parse(moved.body).version, [destination, digest])
    const ownersDigest = await save(ANN, botSchema.parse(moved.body).version, [destination, digest])
    const digestOff = await save(MAX, botSchema.parse(ownersDigest.body).version, [destination])
    const editorMoves = await save(EDDIE, botSchema.parse(ownersDigest.body).version, [destination])

    expect(moved.status).toBe(200)
    expect([withDigest.status, codeOf(withDigest)]).toEqual([403, API_ERROR_CODE.BotChannelsOwnerOnly])
    expect(ownersDigest.status).toBe(200)
    expect([digestOff.status, codeOf(digestOff)]).toEqual([403, API_ERROR_CODE.BotChannelsOwnerOnly])
    expect([editorMoves.status, codeOf(editorMoves)]).toEqual([403, API_ERROR_CODE.BotChannelsOwnerOnly])
  })

  it('publishes by the owner’s rights: a block, the right to publish and a missing name are the owner’s', async () => {
    const bot = await shared()
    await database.user.update({ where: { id: ANN.id }, data: { mayPublish: false, publishDeniedReason: 'Spam' } })
    const denied = await call(MAX, 'PUT', `/bots/${bot.id}/profile`, { published: true })
    await database.user.update({
      where: { id: ANN.id },
      data: { mayPublish: true, publishDeniedReason: null, name: null }
    })
    const unnamed = await call(MAX, 'PUT', `/bots/${bot.id}/profile`, { published: true })
    const anonymous = await call(MAX, 'PUT', `/bots/${bot.id}/profile`, { published: true, anonymous: true })
    await database.user.update({ where: { id: ANN.id }, data: { name: 'Ann Smith' } })

    expect([denied.status, codeOf(denied)]).toEqual([403, API_ERROR_CODE.PublishRefused])
    expect([unnamed.status, codeOf(unnamed)]).toEqual([422, API_ERROR_CODE.AuthorNameMissing])
    expect(anonymous.status).toBe(200)
    // The owner reads the same page, and the manager's own account is no part of it
    expect(botProfileSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}/profile`)).body)).toMatchObject({
      published: true,
      anonymous: true
    })
  })

  it('lets a manager invite nobody, raise nobody and end nobody’s access, themselves included, and lets them leave', async () => {
    const bot = await shared()
    const invited = await call(MAX, 'POST', `/bots/${bot.id}/invitations`, {
      email: 'new@example.com',
      access: 'viewer'
    })
    const raised = await call(MAX, 'PUT', `/bots/${bot.id}/guests/${EDDIE.id}`, { access: 'manager' })
    const self = await call(MAX, 'PUT', `/bots/${bot.id}/guests/${MAX.id}`, { access: 'manager' })
    const ended = await call(MAX, 'DELETE', `/bots/${bot.id}/guests/${EDDIE.id}`)
    const deleted = await call(MAX, 'DELETE', `/bots/${bot.id}`)

    for (const answer of [invited, raised, self, ended, deleted]) {
      expect([answer.status, codeOf(answer)]).toEqual([403, API_ERROR_CODE.BotAccessMissing])
    }
    expect(await database.botInvitation.count({ where: { botId: bot.id } })).toBe(0)
    expect(botGuestListSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}/guests`)).body).guests).toHaveLength(2)
    // The owner may make a guest a manager, and a manager of a bot may leave it
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/guests/${EDDIE.id}`, { access: 'manager' })).status).toBe(200)
    expect((await call(MAX, 'POST', `/bots/${bot.id}/leave`)).status).toBe(200)
    expect((await call(MAX, 'GET', `/bots/${bot.id}`)).status).toBe(404)
  })

  it('invites a person as a manager, and counts them as any guest', async () => {
    const bot = await createBot()
    const invited = invitedSchema.parse(
      (await call(ANN, 'POST', `/bots/${bot.id}/invitations`, { email: 'sam@example.com', access: 'manager' })).body
    )
    const accepted = await call(SAM, 'POST', `/invitations/${invited.invitation.id}/accept`)

    expect(invited.invitation.access).toBe('manager')
    expect(accepted.body).toMatchObject({ botId: bot.id, access: 'manager' })
    expect(botGuestListSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}/guests`)).body).guests).toMatchObject([
      { access: 'manager' }
    ])
    expect((await call(SAM, 'GET', `/bots/${bot.id}/gifts`)).status).toBe(200)
  })

  it('ends an access that the owner ends at the manager’s next request, and reads a word it does not know as a viewer', async () => {
    const bot = await shared()
    expect((await call(MAX, 'PUT', `/bots/${bot.id}/keys/gemini`, { key: OWNER_BOT_KEY })).status).toBe(200)

    expect((await call(ANN, 'DELETE', `/bots/${bot.id}/guests/${MAX.id}`)).status).toBe(200)
    const after = await call(MAX, 'PUT', `/bots/${bot.id}/keys/gemini`, { key: OWNER_BOT_KEY })
    expect(after.status).toBe(404)
    // The manager was told nothing of a value, and what they gave stays
    expect(await database.botApiKey.count({ where: { botId: bot.id } })).toBe(1)
    // A version that does not know the word reads it as a viewer
    await database.botGuest.create({
      data: { botId: bot.id, userId: SAM.id, access: 'boss', createdAt: new Date(), updatedAt: new Date() }
    })
    expect((await call(SAM, 'GET', `/bots/${bot.id}`)).status).toBe(200)
    expect((await call(SAM, 'PUT', `/bots/${bot.id}/keys/gemini`, { key: OWNER_BOT_KEY })).status).toBe(403)
    expect((await call(SAM, 'POST', `/bots/${bot.id}/runs`)).status).toBe(403)
  })
})
