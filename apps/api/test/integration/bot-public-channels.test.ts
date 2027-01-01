import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  API_ERROR_CODE,
  apiErrorSchema,
  botProfileSchema,
  botSchema,
  DIGEST_CHANNEL,
  publicBotSchema,
  type Bot,
  type BotProfile
} from '@quaerentor/contracts'
import { GUEST_ACCESS } from '@quaerentor/modules/bot-access'
import { BOT_GUESTS, type BotGuests } from '@quaerentor/modules/bots'
import type { Database } from '@quaerentor/modules/database'
import { generateSecretKeyPair, HybridSecretEncrypter } from '@quaerentor/modules/secrets'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { testServices } from '../support/services.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// The Telegram channels that the owner of a bot chose to show on its public page (I-243): the one exception to "the public never sees a channel". Through
// the API, as each person reads it: the choice and its refusals, who may make it, when it reaches the public (the snapshot and the review) and when it
// goes at once, the button that counts the press and leads on, and that nothing of any other channel is in any public answer.

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as { destinations: { template: unknown }[] } & Record<string, unknown>

const INVITE = 'https://t.me/+PrivateInvite0001'
const CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36'

/** The destinations of the bot: two that may be shown, a private one, and four that never are. */
const destinations = (modes: Record<string, string> = {}): unknown[] => {
  const template = owner.destinations[0]?.template
  const make = (id: string, network: string, channel: string, mode = 'live'): unknown => ({
    id,
    network,
    channel,
    template,
    mode: modes[id] ?? mode
  })
  return [
    make('main', 'telegram', '@owner_channel'),
    make('second', 'telegram', '@second_channel'),
    make('club', 'telegram', '-1001234567890'),
    make('trial', 'telegram', '@trial_channel', 'test'),
    make('quiet', 'telegram', '@quiet_channel', 'off'),
    make('topic', 'telegram', '-1009876543210/42'),
    make('digest', 'telegram-digest', DIGEST_CHANNEL)
  ]
}

/**
 * What no public answer may ever name when the owner chose `second` and `club` alone: the other channels of the bot, the address of a private one and the
 * invitation link that its button leads to.
 */
const NEVER_PUBLIC = [
  'owner_channel',
  'trial_channel',
  'quiet_channel',
  '9876543210',
  '1234567890',
  'PrivateInvite0001'
]

describe('the channels on the public page of a bot, through the API (I-243)', () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let guests: BotGuests
  let ANN: SignedInUser
  let MAX: SignedInUser
  let EDDIE: SignedInUser
  let SAM: SignedInUser
  let BOB: SignedInUser
  const cognito = new CognitoStub()

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {}
  ): Promise<{ status: number; body: unknown; text: string; location: string | null }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      redirect: 'manual',
      headers: {
        'content-type': 'application/json',
        'user-agent': CHROME,
        ...(user && { cookie: user.cookie }),
        ...headers
      },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    const text = await response.text()
    return {
      status: response.status,
      body: text === '' || response.status === 302 ? null : (JSON.parse(text) as unknown),
      text,
      location: response.headers.get('location')
    }
  }

  const codeOf = (answer: { body: unknown }): string | undefined => {
    const parsed = apiErrorSchema.safeParse(answer.body)
    return parsed.success ? parsed.data.code : undefined
  }

  const createBot = async (modes: Record<string, string> = {}): Promise<Bot> =>
    botSchema.parse(
      (
        await call(ANN, 'POST', '/bots', {
          name: 'News',
          configuration: { ...owner, destinations: destinations(modes) }
        })
      ).body
    )

  const profileOf = async (bot: Bot, user: SignedInUser = ANN): Promise<BotProfile> =>
    botProfileSchema.parse((await call(user, 'GET', `/bots/${bot.id}/profile`)).body)

  const publicOf = async (bot: Bot): Promise<ReturnType<typeof publicBotSchema.parse> | null> => {
    const answer = await call(null, 'GET', `/bots-library/bots/${bot.id}`)
    return answer.status === 200 ? publicBotSchema.parse(answer.body) : null
  }

  const choose = (bot: Bot, channels: unknown[], user: SignedInUser = ANN): ReturnType<typeof call> =>
    call(user, 'PUT', `/bots/${bot.id}/profile`, { channels })

  const SECOND = { destinationId: 'second' }
  const CLUB = { destinationId: 'club', name: 'The club', link: INVITE }

  beforeAll(async () => {
    const test = await createTestDatabase('api_bot_public_channels')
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
    guests = app.get<BotGuests>(BOT_GUESTS)
    ANN = await signedIn(url, cognito, 'ann@example.com')
    MAX = await signedIn(url, cognito, 'max@example.com')
    EDDIE = await signedIn(url, cognito, 'eddie@example.com')
    SAM = await signedIn(url, cognito, 'sam@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    for (const user of [ANN, MAX, EDDIE, SAM, BOB]) await raiseLimits(database, user.id)
    await database.user.update({ where: { id: ANN.id }, data: { name: 'Ann Smith' } })
  })

  beforeEach(async () => {
    await database.botChannelPress.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('offers each live Telegram channel of the bot and no other, every one off at first', async () => {
    const bot = await createBot()

    const profile = await profileOf(bot)

    expect(profile.channels.map(({ destinationId, on }) => [destinationId, on])).toEqual([
      ['main', false],
      ['second', false],
      ['club', false]
    ])
    expect(profile.channels.find(({ destinationId }) => destinationId === 'club')).toMatchObject({
      named: false,
      address: '-1001234567890',
      presses: { total: 0, recent: 0 }
    })
  })

  it('lets the owner and a manager choose, and the editor and the viewer not', async () => {
    const bot = await createBot()
    expect(await guests.grant(bot.id, MAX.id, GUEST_ACCESS.Manager, ANN.id)).toBe(true)
    expect(await guests.grant(bot.id, EDDIE.id, GUEST_ACCESS.Editor, ANN.id)).toBe(true)
    expect(await guests.grant(bot.id, SAM.id, GUEST_ACCESS.Viewer, ANN.id)).toBe(true)

    expect((await choose(bot, [SECOND], ANN)).status).toBe(200)
    expect((await choose(bot, [], MAX)).status).toBe(200)
    expect((await choose(bot, [SECOND], MAX)).status).toBe(200)
    expect((await choose(bot, [], EDDIE)).status).toBe(403)
    expect((await choose(bot, [], SAM)).status).toBe(403)
    expect((await choose(bot, [], BOB)).status).toBe(404)
    expect((await profileOf(bot)).channels.find(({ destinationId }) => destinationId === 'second')?.on).toBe(true)
  })

  it.each([
    ['a private channel with no link', [{ destinationId: 'club', name: 'Club' }]],
    ['a private channel with no name', [{ destinationId: 'club', link: INVITE }]],
    [
      'a private channel with a link that is not Telegram’s',
      [{ ...CLUB, link: 'https://evil.example/+PrivateInvite0001' }]
    ],
    ['a private channel with a link by name', [{ ...CLUB, link: 'https://t.me/some_channel' }]],
    ['a channel with a public name and an invitation link', [{ destinationId: 'second', link: INVITE }]],
    ['a test channel', [{ destinationId: 'trial' }]],
    ['a channel that is off', [{ destinationId: 'quiet' }]],
    ['the personal digest', [{ destinationId: 'digest' }]],
    ['a topic of a group', [{ destinationId: 'topic', name: 'T', link: INVITE }]],
    ['a destination that the bot does not have', [{ destinationId: 'nothing' }]],
    ['one channel twice', [SECOND, SECOND]]
  ])('refuses %s, and keeps what was chosen before', async (_name, channels) => {
    const bot = await createBot()
    expect((await choose(bot, [SECOND])).status).toBe(200)

    const refused = await choose(bot, channels)

    expect(refused.status).toBe(422)
    expect(codeOf(refused)).toBe(API_ERROR_CODE.PublicChannelRefused)
    expect((await profileOf(bot)).channels.filter(({ on }) => on).map(({ destinationId }) => destinationId)).toEqual([
      'second'
    ])
  })

  it('shows a channel on the page once the bot is published, by its name and the button of the service, and never by its link', async () => {
    const bot = await createBot()
    expect((await choose(bot, [SECOND, CLUB])).status).toBe(200)
    expect(await publicOf(bot)).toBeNull()

    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)

    const page = await publicOf(bot)
    expect(page?.channels).toEqual([
      { id: 'second', name: '@second_channel', join: `/api/bots-library/bots/${bot.id}/channels/second/join` },
      { id: 'club', name: 'The club', join: `/api/bots-library/bots/${bot.id}/channels/club/join` }
    ])
    // The invitation link of a private channel is never in an answer; the button leads to it
    expect(JSON.stringify(page)).not.toContain('PrivateInvite0001')
    expect(JSON.stringify(page)).not.toContain('1234567890')
    expect(JSON.stringify(page)).not.toContain('owner_channel')
  })

  it('holds a change of the choice until the next update, but hides a channel at once when it is switched off', async () => {
    const bot = await createBot()
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)
    expect((await publicOf(bot))?.channels).toEqual([])

    // Switching on is a change that the public sees: the bot differs from its snapshot until "Update in the library"
    const on = botProfileSchema.parse((await choose(bot, [SECOND])).body)
    expect(on.snapshot.differences).toContain('public-channels')
    expect((await publicOf(bot))?.channels).toEqual([])

    const updated = botProfileSchema.parse((await call(ANN, 'POST', `/bots/${bot.id}/profile/snapshot`)).body)
    expect(updated.snapshot.differences).not.toContain('public-channels')
    expect((await publicOf(bot))?.channels.map(({ id }) => id)).toEqual(['second'])

    // Switching off hides it at once, and the snapshot is behind until the next update
    const off = botProfileSchema.parse((await choose(bot, [])).body)
    expect((await publicOf(bot))?.channels).toEqual([])
    expect(off.snapshot.differences).toContain('public-channels')
    // Switching on again brings back what the snapshot held only with the update
    expect((await choose(bot, [SECOND])).status).toBe(200)
    expect((await publicOf(bot))?.channels.map(({ id }) => id)).toEqual(['second'])
  })

  it('hides a channel at once when it is taken off the bot or put out of live, and shows nothing for it after', async () => {
    const bot = await createBot()
    expect((await choose(bot, [SECOND, CLUB])).status).toBe(200)
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)
    expect((await publicOf(bot))?.channels.map(({ id }) => id)).toEqual(['second', 'club'])

    const moved = await call(ANN, 'PUT', `/bots/${bot.id}`, {
      version: bot.version,
      configuration: { ...owner, destinations: destinations({ second: 'test' }) }
    })
    expect(moved.status).toBe(200)

    expect((await publicOf(bot))?.channels.map(({ id }) => id)).toEqual(['club'])
    const press = await call(null, 'GET', `/bots-library/bots/${bot.id}/channels/second/join`)
    expect(press.status).toBe(404)
    expect(await database.botChannelPress.count()).toBe(0)
    // The page of the cabinet offers only what is live now
    expect((await profileOf(bot)).channels.map(({ destinationId }) => destinationId)).toEqual(['main', 'club'])
  })

  it('hides every channel of a bot that is blocked, taken out or not public, and a press then leads nowhere', async () => {
    const bot = await createBot()
    expect((await choose(bot, [SECOND])).status).toBe(200)
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)
    expect((await call(null, 'GET', `/bots-library/bots/${bot.id}/channels/second/join`)).status).toBe(302)

    await database.botProfile.update({ where: { botId: bot.id }, data: { blockedAt: new Date() } })
    expect(await publicOf(bot)).toBeNull()
    expect((await call(null, 'GET', `/bots-library/bots/${bot.id}/channels/second/join`)).status).toBe(404)

    await database.botProfile.update({ where: { botId: bot.id }, data: { blockedAt: null } })
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: false })).status).toBe(200)
    expect((await call(null, 'GET', `/bots-library/bots/${bot.id}/channels/second/join`)).status).toBe(404)
  })

  describe('the button', () => {
    const publish = async (): Promise<Bot> => {
      const bot = await createBot()
      expect((await choose(bot, [SECOND, CLUB])).status).toBe(200)
      expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)
      return bot
    }
    const pressesOf = async (bot: Bot, channel: string): Promise<number> =>
      (await database.botChannelPress.findMany({ where: { botId: bot.id, destinationId: channel } })).reduce(
        (sum, { presses }) => sum + presses,
        0
      )

    it('sends the visitor to the link stored for the channel and counts the press once', async () => {
      const bot = await publish()

      const named = await call(null, 'GET', `/bots-library/bots/${bot.id}/channels/second/join`)
      const invited = await call(null, 'GET', `/bots-library/bots/${bot.id}/channels/club/join`)

      expect(named.status).toBe(302)
      expect(named.location).toBe('https://t.me/second_channel')
      expect(invited.status).toBe(302)
      expect(invited.location).toBe(INVITE)
      expect(await pressesOf(bot, 'second')).toBe(1)
      expect(await pressesOf(bot, 'club')).toBe(1)
    })

    it('never leads to an address of the request, and is never cached', async () => {
      const bot = await publish()

      const pressed = await call(
        null,
        'GET',
        `/bots-library/bots/${bot.id}/channels/second/join?url=https://evil.example&redirect=https://evil.example`,
        undefined,
        { referer: 'https://evil.example/', host: 'evil.example' }
      )

      expect(pressed.location).toBe('https://t.me/second_channel')
      const response = await fetch(`${url}/api/bots-library/bots/${bot.id}/channels/second/join`, {
        redirect: 'manual',
        headers: { 'user-agent': CHROME }
      })
      expect(response.headers.get('cache-control')).toBe('no-store')
    })

    it('does not count a crawler, the preview of a link, a HEAD or a fetch ahead of the press, and leads them on all the same', async () => {
      const bot = await publish()
      const path = `/bots-library/bots/${bot.id}/channels/second/join`

      const bots = [
        'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
        'TelegramBot (like TwitterBot)',
        'facebookexternalhit/1.1',
        'Slackbot-LinkExpanding 1.0',
        'WhatsApp/2.23'
      ]
      for (const agent of bots) {
        expect((await call(null, 'GET', path, undefined, { 'user-agent': agent })).status).toBe(302)
      }
      expect((await call(null, 'HEAD', path)).status).toBe(302)
      expect((await call(null, 'GET', path, undefined, { 'sec-purpose': 'prefetch' })).status).toBe(302)
      expect(await pressesOf(bot, 'second')).toBe(0)

      expect((await call(null, 'GET', path)).status).toBe(302)
      expect(await pressesOf(bot, 'second')).toBe(1)
    })

    it('answers 404 for a channel that is not shown: one that was never chosen, one of the bot that is not offered, a name that is no channel', async () => {
      const bot = await publish()
      for (const channel of ['main', 'trial', 'quiet', 'digest', 'topic', 'nothing', '..%2Fsecond', '%00']) {
        const answer = await call(null, 'GET', `/bots-library/bots/${bot.id}/channels/${channel}/join`)
        expect({ channel, status: answer.status, location: answer.location }).toEqual({
          channel,
          status: 404,
          location: null
        })
      }
      expect((await call(null, 'GET', `/bots-library/bots/not-an-id/channels/second/join`)).status).toBe(404)
      expect(await database.botChannelPress.count()).toBe(0)
    })

    it('tells the owner the presses of each channel, in all and for the last days, and the admins the sum for the library', async () => {
      const bot = await publish()
      const path = `/bots-library/bots/${bot.id}/channels/second/join`
      for (let press = 0; press < 3; press += 1) expect((await call(null, 'GET', path)).status).toBe(302)
      // An older day counts in all and no longer in the last days
      await database.botChannelPress.create({
        data: { botId: bot.id, destinationId: 'second', day: new Date('2020-01-01'), presses: 10 }
      })

      const profile = await profileOf(bot)

      expect(profile.channels.find(({ destinationId }) => destinationId === 'second')?.presses).toEqual({
        total: 13,
        recent: 3
      })
      expect(profile.channels.find(({ destinationId }) => destinationId === 'club')?.presses).toEqual({
        total: 0,
        recent: 0
      })
    })
  })

  it('lets a visitor see no channel but the chosen one in any open answer, and a copy none at all', async () => {
    const bot = await createBot()
    expect((await choose(bot, [SECOND, CLUB])).status).toBe(200)
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)
    expect((await call(null, 'GET', `/bots-library/bots/${bot.id}/channels/second/join`)).status).toBe(302)

    const read: string[] = []
    for (const [method, path, body] of [
      ['GET', `/bots-library/bots/${bot.id}`],
      ['GET', `/bots-library/bots/${bot.id}/runs`],
      ['POST', '/bots-library/search', {}],
      ['GET', '/bots-library/landing/uk']
    ] as const) {
      for (const user of [null, BOB]) read.push((await call(user, method, path, body)).text)
    }
    read.push((await call(BOB, 'GET', `/bots-library/bots/${bot.id}/copy`)).text)
    for (const text of read) {
      for (const never of NEVER_PUBLIC) expect(text.includes(never)).toBe(false)
    }
    expect(read[0]).toContain('The club')
    expect(read[0]).toContain('@second_channel')

    const copied = await call(BOB, 'POST', `/bots-library/bots/${bot.id}/copy`, {})
    expect(copied.status).toBe(200)
    const copy = (copied.body as { botId: string }).botId
    const profile = botProfileSchema.parse((await call(BOB, 'GET', `/bots/${copy}/profile`)).body)
    expect(profile.channels).toEqual([])
    const stored = await database.botProfile.findUnique({ where: { botId: copy } })
    expect(stored?.channels ?? []).toEqual([])
    expect(await database.botChannelPress.count({ where: { botId: copy } })).toBe(0)
    const copyBot = botSchema.parse((await call(BOB, 'GET', `/bots/${copy}`)).body)
    // The copy has no channel of the original's, only the personal digest that every bot starts with
    expect(copyBot.configuration.destinations.map(({ network }) => network)).toEqual(['telegram-digest'])
  })

  it('goes with the bot: its presses are deleted with it', async () => {
    const bot = await createBot()
    expect((await choose(bot, [SECOND])).status).toBe(200)
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)
    expect((await call(null, 'GET', `/bots-library/bots/${bot.id}/channels/second/join`)).status).toBe(302)
    expect(await database.botChannelPress.count({ where: { botId: bot.id } })).toBe(1)

    await database.bot.delete({ where: { id: bot.id } })

    expect(await database.botChannelPress.count({ where: { botId: bot.id } })).toBe(0)
  })
})
