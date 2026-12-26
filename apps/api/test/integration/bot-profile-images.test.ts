import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  API_ERROR_CODE,
  botProfileSchema,
  botSchema,
  publicBotSchema,
  tagSuggestionsSchema,
  type Bot
} from '@quaerentor/contracts'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { MemoryFiles } from '../../../../packages/modules/test/support/accounts/memory-files.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { testServices } from '../support/services.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])

describe("the API's pictures, preview and tags of a bot's public profile (task 25.2)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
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

  const create = async (user: SignedInUser, tags: string[] = []): Promise<Bot> =>
    botSchema.parse(
      (
        await call(user, 'POST', '/bots', {
          name: 'News',
          configuration: { ...owner, tags, language: 'uk', timeZone: 'Europe/Kyiv' }
        })
      ).body
    )

  beforeAll(async () => {
    const test = await createTestDatabase('api_bot_profile_images')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, files, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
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
    files.failing.clear()
    for (const { id, name } of [
      { id: ANN.id, name: 'Ann Smith' },
      { id: BOB.id, name: 'Bob Jones' }
    ]) {
      await database.user.update({ where: { id }, data: { name, avatarKey: null, mayPublish: true } })
    }
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('keeps an image and a cover, serves them from the service, replaces them and deletes the file before', async () => {
    const bot = await create(ANN)

    const set = botProfileSchema.parse(
      (await call(ANN, 'PUT', `/bots/${bot.id}/profile/images/image`, { image: JPEG.toString('base64') })).body
    )
    expect(set).toMatchObject({ imagesAvailable: true, coverImage: null })
    expect(set.image).toMatch(/^\/api\/files\/bot-images\/[0-9a-f-]{36}\.jpg$/)
    const served = await fetch(`${url}${set.image ?? ''}`, { headers: { cookie: ANN.cookie } })
    expect(served.status).toBe(200)
    expect(served.headers.get('content-type')).toBe('image/jpeg')
    // Not published yet, so only its owner reads it (I-194); the bots library's own tests cover who reads a picture
    expect(served.headers.get('cache-control')).toBe('private, no-store')
    expect(Buffer.from(await served.arrayBuffer())).toEqual(JPEG)

    const replaced = botProfileSchema.parse(
      (await call(ANN, 'PUT', `/bots/${bot.id}/profile/images/image`, { image: JPEG.toString('base64') })).body
    )
    expect(replaced.image).not.toBe(set.image)
    expect(files.files.size).toBe(1)
    expect((await fetch(`${url}${set.image ?? ''}`, { headers: { cookie: ANN.cookie } })).status).toBe(404)

    await call(ANN, 'PUT', `/bots/${bot.id}/profile/images/cover`, { image: JPEG.toString('base64') })
    expect(files.files.size).toBe(2)
    const colour = botProfileSchema.parse(
      (await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { coverColor: 'teal' })).body
    )
    expect(colour).toMatchObject({ coverImage: null, coverColor: 'teal' })
    expect(files.files.size).toBe(1)

    const removed = botProfileSchema.parse((await call(ANN, 'DELETE', `/bots/${bot.id}/profile/images/image`)).body)
    expect(removed.image).toBeNull()
    expect(files.files.size).toBe(0)
  })

  it('refuses what is not a JPEG of the size of an avatar, the bot of another user, a slot that is none, and a visitor with no sign-in', async () => {
    const bot = await create(ANN)
    const image = JPEG.toString('base64')

    for (const refused of [
      Buffer.from('GIF89a').toString('base64'),
      Buffer.concat([JPEG, Buffer.alloc(64 * 1024)]).toString('base64')
    ]) {
      const response = await call(ANN, 'PUT', `/bots/${bot.id}/profile/images/image`, { image: refused })
      expect(response).toMatchObject({ status: 422, body: { code: API_ERROR_CODE.ImageRefused } })
    }
    expect((await call(BOB, 'PUT', `/bots/${bot.id}/profile/images/image`, { image })).status).toBe(404)
    expect((await call(BOB, 'DELETE', `/bots/${bot.id}/profile/images/image`)).status).toBe(404)
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile/images/banner`, { image })).status).toBe(404)
    expect((await call(null, 'PUT', `/bots/${bot.id}/profile/images/image`, { image })).status).toBe(401)
    expect((await call(null, 'GET', `/bots/${bot.id}/profile/preview`)).status).toBe(401)
    expect(files.files.size).toBe(0)
    expect((await fetch(`${url}/api/files/bot-images/nothing.jpg`)).status).toBe(404)
    expect(
      (await fetch(`${url}/api/files/bot-images/${'0'.repeat(8)}-0000-4000-8000-${'0'.repeat(12)}.jpg`)).status
    ).toBe(404)
  })

  it('says the storage is not there when it fails, and keeps no key', async () => {
    const bot = await create(ANN)
    files.failing.add('put')

    const response = await call(ANN, 'PUT', `/bots/${bot.id}/profile/images/image`, { image: JPEG.toString('base64') })

    expect(response).toMatchObject({ status: 503, body: { code: API_ERROR_CODE.FilesUnavailable } })
    expect(await database.botProfile.count()).toBe(0)
  })

  it('deletes the files of a bot with the bot', async () => {
    const bot = await create(ANN)
    await call(ANN, 'PUT', `/bots/${bot.id}/profile/images/image`, { image: JPEG.toString('base64') })
    await call(ANN, 'PUT', `/bots/${bot.id}/profile/images/cover`, { image: JPEG.toString('base64') })
    expect(files.files.size).toBe(2)

    expect((await call(ANN, 'DELETE', `/bots/${bot.id}`)).status).toBe(200)

    expect(files.files.size).toBe(0)
  })

  it('shows its owner alone the preview of a bot that is not published, as everyone would read it, with no owner and no key', async () => {
    const bot = await create(ANN, ['News'])
    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { description: 'Daily news', coverColor: 'blue' })

    const response = await call(ANN, 'GET', `/bots/${bot.id}/profile/preview`)

    expect(publicBotSchema.parse(response.body)).toMatchObject({
      id: bot.id,
      tags: ['News'],
      description: 'Daily news',
      coverColor: 'blue',
      author: { name: 'Ann Smith' }
    })
    expect(JSON.stringify(response.body)).not.toContain('owner_channel')
    expect((await call(null, 'GET', `/bots-library/bots/${bot.id}`)).status).toBe(404)
    expect((await call(BOB, 'GET', `/bots/${bot.id}/profile/preview`)).status).toBe(404)
  })

  it('suggests the tags of the public bots of other users, and of none that is hidden', async () => {
    const hidden = await create(BOB, ['Secret'])
    const shown = await create(BOB, ['News', 'Sport'])
    await call(BOB, 'PUT', `/bots/${shown.id}/profile`, { published: true })

    const mine = tagSuggestionsSchema.parse((await call(ANN, 'GET', '/bots-library/tag-suggestions')).body)
    const theirs = tagSuggestionsSchema.parse((await call(BOB, 'GET', '/bots-library/tag-suggestions')).body)

    expect(mine.tags).toEqual(['news', 'sport'])
    expect(theirs.tags).toEqual([])
    expect(hidden.id).not.toBe(shown.id)
    expect((await call(null, 'GET', '/bots-library/tag-suggestions')).status).toBe(401)
  })
})
