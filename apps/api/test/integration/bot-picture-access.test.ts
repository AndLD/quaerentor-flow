import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import { botProfileSchema, botSchema, PERMISSION, roleSchema, type Bot } from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { MemoryFiles } from '../../../../packages/modules/test/support/accounts/memory-files.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { seedSnapshot } from '../../../../packages/modules/test/support/snapshots.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// The pictures of a bot are open to everyone only while the bot is in the bots library (I-194), through the API: each reason why a bot is not public,
// and who still reads the picture.

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])

describe("the API's pictures of a bot and the bots library (I-194)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let MANAGER: SignedInUser
  let OTHER_ADMIN: SignedInUser
  let NO_SECOND_FACTOR: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  const files = new MemoryFiles()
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
    const text = await response.text()
    return { status: response.status, body: text === '' ? null : (JSON.parse(text) as unknown) }
  }

  /** The picture at a path, as a person with this session asks for it. */
  const picture = (user: SignedInUser | null, path: string | null): Promise<Response> =>
    fetch(`${url}${path ?? '/api/files/bot-images/none'}`, { headers: user ? { cookie: user.cookie } : {} })
  const status = async (user: SignedInUser | null, path: string | null): Promise<number> =>
    (await picture(user, path)).status

  async function roleOf(name: string, user: SignedInUser, permissions: string[]): Promise<void> {
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
  }

  /** A bot of Ann with an image and a cover image, published; the addresses of the two. */
  async function published(): Promise<{ bot: Bot; paths: [string, string] }> {
    const bot = botSchema.parse(
      (
        await call(ANN, 'POST', '/bots', {
          name: 'News',
          configuration: { ...owner, tags: ['News'], language: 'uk', timeZone: 'Europe/Kyiv' }
        })
      ).body
    )
    for (const slot of ['image', 'cover']) {
      await call(ANN, 'PUT', `/bots/${bot.id}/profile/images/${slot}`, { image: JPEG.toString('base64') })
    }
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)
    const profile = botProfileSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}/profile`)).body)
    return { bot, paths: [profile.image ?? '', profile.coverImage ?? ''] }
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_bot_picture_access')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, files, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    MANAGER = await signedInWithSecondFactor(url, cognito, 'manager@example.com')
    OTHER_ADMIN = await signedInWithSecondFactor(url, cognito, 'other@example.com')
    NO_SECOND_FACTOR = await signedIn(url, cognito, 'plain@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    await roleOf('library watchers', VIEWER, [PERMISSION.BotsLibraryView])
    await roleOf('library managers', MANAGER, [PERMISSION.BotsLibraryManage])
    await roleOf('bot watchers', OTHER_ADMIN, [PERMISSION.BotsView])
    await roleOf('library without the factor', NO_SECOND_FACTOR, [PERMISSION.BotsLibraryView])
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    await raiseLimits(database, ANN.id)
    await raiseLimits(database, BOB.id)
  })

  beforeEach(async () => {
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    files.files.clear()
    await database.accountDeletion.deleteMany()
    await database.user.update({
      where: { id: ANN.id },
      data: { name: 'Ann Smith', avatarKey: null, mayPublish: true, access: 'active' }
    })
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('serves the pictures of a bot in the library to everyone, kept for a minute and asked for again', async () => {
    const { paths } = await published()

    for (const path of paths) {
      for (const user of [null, BOB, ANN, VIEWER]) {
        const served = await picture(user, path)
        expect(served.status).toBe(200)
        expect(Buffer.from(await served.arrayBuffer())).toEqual(JPEG)
      }
      const visitor = await picture(null, path)
      expect(visitor.headers.get('cache-control')).toBe('public, max-age=60')
      expect(visitor.headers.get('vary')).toBe('Cookie')
      expect(visitor.headers.get('cache-control')).not.toContain('immutable')
    }
  })

  const closings: [string, (botId: string) => Promise<unknown>][] = [
    ['switched off by its user', (botId) => call(ANN, 'PUT', `/bots/${botId}/profile`, { published: false })],
    [
      'blocked by an admin',
      (botId) =>
        database.botProfile.update({ where: { botId }, data: { blockedAt: new Date(), blockedReason: 'Spam' } })
    ],
    ['waiting for a review', (botId) => database.botProfile.update({ where: { botId }, data: { review: 'waiting' } })],
    ['rejected in a review', (botId) => database.botProfile.update({ where: { botId }, data: { review: 'rejected' } })],
    [
      'of an author whose right to publish is taken',
      () => database.user.update({ where: { id: ANN.id }, data: { mayPublish: false } })
    ],
    ['of a blocked account', () => database.user.update({ where: { id: ANN.id }, data: { access: 'blocked' } })],
    [
      'of an account whose deletion is asked for',
      () =>
        database.accountDeletion.create({
          data: { userId: ANN.id, requestedAt: new Date(), eraseAt: new Date(Date.now() + 86_400_000) }
        })
    ],
    [
      'of an author with no name, who is not anonymous',
      () => database.user.update({ where: { id: ANN.id }, data: { name: null } })
    ],
    ['with no public snapshot', (botId) => database.botSnapshot.deleteMany({ where: { botId } })]
  ]

  it.each(closings)(
    'answers as a file that does not exist to a visitor and another user when the bot is %s',
    async (_, close) => {
      const { bot, paths } = await published()
      await close(bot.id)

      for (const path of paths) {
        for (const user of [null, BOB, OTHER_ADMIN, NO_SECOND_FACTOR]) {
          const refused = await picture(user, path)
          expect(refused.status).toBe(404)
          expect(refused.headers.get('cache-control')).toBe('no-store')
        }
      }
      // The files stay, since the owner may publish the bot again
      expect(files.files.size).toBe(2)
    }
  )

  it('still gives the pictures of a bot that is not public to an admin who sees the library, and to the owner of the bot when signed in', async () => {
    const { bot, paths } = await published()
    await database.botProfile.update({ where: { botId: bot.id }, data: { review: 'waiting' } })

    for (const path of paths) {
      for (const user of [VIEWER, MANAGER, OWNER]) expect(await status(user, path)).toBe(200)
      const owned = await picture(ANN, path)
      expect(owned.status).toBe(200)
      expect(owned.headers.get('cache-control')).toBe('private, no-store')
      expect(owned.headers.get('vary')).toBe('Cookie')
    }
  })

  it('opens the pictures again when the bot is published again, with the same addresses', async () => {
    const { bot, paths } = await published()
    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: false })
    for (const path of paths) expect(await status(null, path)).toBe(404)

    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })

    for (const path of paths) expect(await status(null, path)).toBe(200)
  })

  it('does not open a picture that was uploaded and not published, but to its owner', async () => {
    const bot = botSchema.parse(
      (
        await call(ANN, 'POST', '/bots', {
          name: 'News',
          configuration: { ...owner, language: 'uk', timeZone: 'Europe/Kyiv' }
        })
      ).body
    )
    const set = botProfileSchema.parse(
      (await call(ANN, 'PUT', `/bots/${bot.id}/profile/images/image`, { image: JPEG.toString('base64') })).body
    )

    expect(await status(ANN, set.image)).toBe(200)
    for (const user of [null, BOB, VIEWER, MANAGER, OTHER_ADMIN]) expect(await status(user, set.image)).toBe(404)
  })

  it('does not open a picture that the user replaced, and gives an admin the one of the update that waits', async () => {
    const { bot, paths } = await published()
    const replaced = botProfileSchema.parse(
      (await call(ANN, 'PUT', `/bots/${bot.id}/profile/images/image`, { image: JPEG.toString('base64') })).body
    )

    // The public snapshot still shows the first picture; the new one is in the profile only
    expect(await status(null, paths[0])).toBe(200)
    expect(await status(null, replaced.image)).toBe(404)
    expect(await status(VIEWER, replaced.image)).toBe(404)
    expect(await status(ANN, replaced.image)).toBe(200)

    await seedSnapshot(database, bot.id, { status: 'waiting' })

    expect(await status(null, replaced.image)).toBe(404)
    expect(await status(VIEWER, replaced.image)).toBe(200)
    expect(await status(OTHER_ADMIN, replaced.image)).toBe(404)
  })

  it('answers 404 for a name that is none, and for a picture of a bot that was deleted', async () => {
    const { bot, paths } = await published()
    expect(await status(null, '/api/files/bot-images/nothing.jpg')).toBe(404)
    expect(await status(ANN, '/api/files/bot-images/nothing.jpg')).toBe(404)

    await call(ANN, 'DELETE', `/bots/${bot.id}`)

    for (const path of paths) expect(await status(ANN, path)).toBe(404)
    expect(files.files.size).toBe(0)
  })
})
