import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  API_ERROR_CODE,
  apiErrorSchema,
  automaticSourcesSchema,
  botProfileSchema,
  botSchema,
  libraryPageSchema,
  publicBotRunsSchema,
  publicBotSchema,
  type Bot
} from '@quaerentor/contracts'
import type { Database } from '@quaerentor/modules/database'
import { BOTS, type Bots } from '@quaerentor/modules/bots'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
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
const withTags = { ...owner, tags: ['News', 'Ukraine'] }

/** What no answer of the public routes may hold, whatever the bot: the channel, the data requests, the keys, the owner. */
/** What no open answer may hold: the channel, the old secret headers, the tokens and the review (the data requests are shown as typed since I-193). */
const NEVER = ['owner_channel', 'secretHeaders', 'channel"', 'tokens', 'reviewRules', 'reviewBeforePublishing']

interface LibraryRow {
  readonly id: string
  readonly kind: string
  readonly address: string
  readonly name: string
  readonly visibility: string
  readonly addedBy: string
  readonly createdAt: Date
  readonly updatedAt: Date
}

describe("the API's bots library (task 25.1)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let ANN: SignedInUser
  let BOB: SignedInUser
  const cognito = new CognitoStub()

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown; text: string; headers: Headers }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    const text = await response.text()
    return { status: response.status, body: JSON.parse(text) as unknown, text, headers: response.headers }
  }

  const create = async (user: SignedInUser): Promise<Bot> =>
    botSchema.parse(
      (
        await call(user, 'POST', '/bots', {
          name: 'News',
          configuration: { ...withTags, language: 'uk', timeZone: 'Europe/Kyiv' }
        })
      ).body
    )

  beforeAll(async () => {
    const test = await createTestDatabase('api_bots_library')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    await raiseLimits(database, ANN.id)
    await raiseLimits(database, BOB.id)
  })

  beforeEach(async () => {
    await database.delivery.deleteMany()
    await database.run.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.user.update({
      where: { id: ANN.id },
      data: { name: 'Ann Smith', avatarKey: null, mayPublish: true, publishDeniedReason: null }
    })
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('keeps the profile of a bot to its owner, and needs a sign-in', async () => {
    const bot = await create(ANN)

    expect((await call(null, 'GET', `/bots/${bot.id}/profile`)).status).toBe(401)
    expect((await call(null, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(401)
    expect((await call(BOB, 'GET', `/bots/${bot.id}/profile`)).status).toBe(404)
    expect((await call(BOB, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(404)
    expect((await call(ANN, 'GET', '/bots/not-an-id/profile')).status).toBe(404)
    expect(await database.botProfile.count()).toBe(0)
  })

  it('says that no image can be kept where no file storage is set, and refuses one with 503 (task 25.2)', async () => {
    const bot = await create(ANN)

    expect(botProfileSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}/profile`)).body).imagesAvailable).toBe(false)
    expect(
      await call(ANN, 'PUT', `/bots/${bot.id}/profile/images/image`, {
        image: Buffer.from([0xff, 0xd8, 0xff]).toString('base64')
      })
    ).toMatchObject({ status: 503, body: { code: API_ERROR_CODE.FilesUnavailable } })
    expect(await database.botProfile.count()).toBe(0)
  })

  it('shows an owner a profile that is not published, with nothing set, until they change it', async () => {
    const bot = await create(ANN)

    expect(botProfileSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}/profile`)).body)).toMatchObject({
      botId: bot.id,
      published: false,
      public: false,
      anonymous: false,
      authorName: 'Ann Smith',
      mayPublish: true
    })
  })

  it('refuses a body that sets what the admins set, or nothing', async () => {
    const bot = await create(ANN)

    for (const body of [
      {},
      { blockedReason: 'no' },
      { review: 'approved' },
      { promoted: true },
      { coverColor: 'nope' }
    ]) {
      expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, body)).status).toBe(400)
    }
  })

  it('shows no bot to the public before its user publishes it, and the same answer for a bot that is not there', async () => {
    const bot = await create(ANN)
    const unknown = '00000000-0000-4000-8000-0000000000ff'

    const hidden = await call(null, 'GET', `/bots-library/bots/${bot.id}`)
    const missing = await call(null, 'GET', `/bots-library/bots/${unknown}`)

    expect(hidden.status).toBe(404)
    expect(missing.status).toBe(404)
    expect(hidden.body).toEqual({ ...(missing.body as object) })
    expect((await call(null, 'GET', '/bots-library/bots/not-an-id')).status).toBe(404)
  })

  it('shows a published bot to everyone with its author, its tags and what may be shown of its settings, and never anything private', async () => {
    const bot = await create(ANN)
    const published = await call(ANN, 'PUT', `/bots/${bot.id}/profile`, {
      published: true,
      description: 'Daily news. Write to https://t.me/ownerchannel?start=KEY',
      coverColor: 'teal'
    })
    expect(published.status).toBe(200)
    expect(botProfileSchema.parse(published.body)).toMatchObject({ published: true, public: true, coverColor: 'teal' })

    for (const visitor of [null, BOB, ANN]) {
      const read = await call(visitor, 'GET', `/bots-library/bots/${bot.id}`)
      const view = publicBotSchema.parse(read.body)

      expect(read.status).toBe(200)
      expect(read.headers.get('cache-control')).toBe('no-store')
      expect(view).toMatchObject({
        id: bot.id,
        name: 'News',
        tags: ['News', 'Ukraine'],
        language: 'uk',
        likes: 0,
        promoted: false,
        author: { name: 'Ann Smith', avatar: null },
        coverColor: 'teal'
      })
      // A text is shown as its author typed it (I-193)
      expect(view.description).toBe('Daily news. Write to https://t.me/ownerchannel?start=KEY')
      expect(view.settings.schedule).toEqual({ times: ['07:00', '16:00'], timeZone: 'Europe/Kyiv' })
      expect(view.settings.topics.length).toBeGreaterThan(0)
      expect(view.settings.templates).toHaveLength(1)
      for (const word of NEVER) expect(read.text).not.toContain(word)
      for (const private_ of ['ann@example.com', ANN.id]) expect(read.text).not.toContain(private_)
    }
  })

  it('shows the sources of a bot’s set, cut to their place, approved or not, and never a private one (I-201)', async () => {
    const bot = await create(ANN)
    const at = new Date('2026-12-24T10:00:00Z')
    const entry = (name: string, visibility: string, address: string, kind = 'feed'): LibraryRow => ({
      id: crypto.randomUUID(),
      kind,
      address,
      name,
      visibility,
      addedBy: ANN.id,
      createdAt: at,
      updatedAt: at
    })
    const entries = [
      entry('Open feed', 'approved', 'https://open.example/rss?apikey=SECRETKEY'),
      entry('Open site', 'approved', 'open.example', 'domain'),
      entry('Draft feed', 'approved', 'https://draft.example/rss'),
      entry('Private feed', 'private', 'https://private.example/rss'),
      entry('Rejected feed', 'rejected', 'https://rejected.example/rss'),
      entry('Rejected site', 'rejected', 'rejected-site.example', 'domain'),
      entry('Typed by Ann', 'pending', 'waiting-site.example', 'domain')
    ]
    // The bot reads the open feed in its live settings; the draft feed is in the table of the library only
    const stored = (await database.botVersion.findFirstOrThrow({ where: { botId: bot.id } })).configuration as {
      sources: { sources: unknown[] }
    }
    stored.sources.sources.push({
      id: 'open',
      kind: 'rss',
      enabled: true,
      maxCandidates: 10,
      feeds: [{ domain: 'open.example', url: 'https://open.example/rss?apikey=SECRETKEY' }]
    })
    await database.botVersion.updateMany({ where: { botId: bot.id }, data: { configuration: stored as never } })
    await database.libraryEntry.createMany({ data: entries })
    await database.libraryUse.createMany({
      data: entries.map(({ id }) => ({ botId: bot.id, entryId: id, createdAt: at }))
    })
    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })

    const read = await call(null, 'GET', `/bots-library/bots/${bot.id}`)

    expect(publicBotSchema.parse(read.body).settings.sources).toEqual(
      expect.arrayContaining([
        { kind: 'domain', address: 'open.example', name: 'Open site', found: false },
        { kind: 'feed', address: 'https://open.example/rss', name: 'Open feed', found: false },
        // No admin approved these: they are shown, by their addresses and not by the names that Ann typed
        { kind: 'domain', address: 'rejected-site.example', name: 'rejected-site.example', found: false },
        { kind: 'domain', address: 'waiting-site.example', name: 'waiting-site.example', found: false }
      ])
    )
    expect(publicBotSchema.parse(read.body).settings.sources).toHaveLength(4)
    expect(read.text).not.toContain('Typed by Ann')
    // The library's list is cut to the place of each source; the bot's own feeds are its settings, shown as typed (I-193), so an author keeps a feed private
    expect(JSON.stringify(publicBotSchema.parse(read.body).settings.sources)).not.toContain('SECRETKEY')
    for (const word of ['private.example', 'rejected.example', 'draft.example']) expect(read.text).not.toContain(word)
    // A feed that the bot's settings do not read is not the bot's, whatever the library holds of it
    expect(publicBotSchema.parse(read.body).settings.searchSources.sources).toContainEqual(
      expect.objectContaining({ feeds: [{ domain: 'open.example', url: 'https://open.example/rss?apikey=SECRETKEY' }] })
    )
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
  })

  it('keeps a source off the page of the bot while its author marks it private, and puts it back when they switch the mark off (I-197)', async () => {
    const bot = await create(ANN)
    const at = new Date('2026-12-24T10:00:00Z')
    const row = (name: string, address: string): LibraryRow => ({
      id: crypto.randomUUID(),
      kind: 'domain',
      address,
      name,
      visibility: 'approved',
      addedBy: ANN.id,
      createdAt: at,
      updatedAt: at
    })
    const [kept, hidden] = [row('Kept site', 'kept.example'), row('Hidden site', 'hidden.example')] as const
    await database.libraryEntry.createMany({ data: [kept, hidden] })
    await database.libraryUse.createMany({
      data: [kept, hidden].map(({ id }) => ({ botId: bot.id, entryId: id, createdAt: at }))
    })
    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })
    const shown = async (): Promise<string[]> => {
      const read = await call(null, 'GET', `/bots-library/bots/${bot.id}`)
      return publicBotSchema.parse(read.body).settings.sources.map(({ address }) => address)
    }
    expect((await shown()).sort()).toEqual(['hidden.example', 'kept.example'])

    const on = await call(ANN, 'POST', `/bots/${bot.id}/sources/marks`, {
      kind: 'domain',
      address: 'hidden.example',
      private: true
    })
    expect(on.status).toBe(200)
    expect(
      (on.body as { sources: { address: string; private: boolean; shared: boolean }[] }).sources.find(
        ({ address }) => address === 'hidden.example'
      )
    ).toMatchObject({ private: true, shared: true })
    // The library shows the sources as they were until the update, and says that the update carries the change
    expect((await shown()).sort()).toEqual(['hidden.example', 'kept.example'])
    expect(
      botProfileSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}/profile`)).body).snapshot.differences
    ).toEqual(['sources'])
    expect((await call(ANN, 'POST', `/bots/${bot.id}/profile/snapshot`)).status).toBe(200)
    expect(await shown()).toEqual(['kept.example'])
    // The bot reads it as before, and the entry stays in the library for others
    expect(await database.libraryUse.count({ where: { botId: bot.id } })).toBe(2)
    expect((await call(ANN, 'GET', `/bots/${bot.id}/sources`)).text).toContain('hidden.example')
    expect((await call(null, 'GET', `/bots-library/bots/${bot.id}`)).text).not.toContain('hidden.example')
    expect((await call(null, 'POST', '/bots-library/search', {})).text).not.toContain('hidden.example')

    const off = await call(ANN, 'POST', `/bots/${bot.id}/sources/marks`, {
      kind: 'domain',
      address: 'hidden.example',
      private: false
    })
    expect(off.status).toBe(200)
    expect(await shown()).toEqual(['kept.example'])
    expect((await call(ANN, 'POST', `/bots/${bot.id}/profile/snapshot`)).status).toBe(200)
    expect((await shown()).sort()).toEqual(['hidden.example', 'kept.example'])
    expect(
      (
        await call(ANN, 'POST', `/bots/${bot.id}/sources/marks`, {
          kind: 'domain',
          address: 'no.example',
          private: true
        })
      ).status
    ).toBe(404)
    expect(
      (
        await call(null, 'POST', `/bots/${bot.id}/sources/marks`, {
          kind: 'domain',
          address: 'hidden.example',
          private: true
        })
      ).status
    ).toBe(401)
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
  })

  it('makes a source that the author added private in the library too, and shares it again as a new entry, awaiting a review (I-197)', async () => {
    const bot = await create(ANN)
    const added = await call(ANN, 'POST', `/bots/${bot.id}/sources`, {
      kind: 'outlet',
      address: 'mine.example',
      name: 'Mine',
      private: false
    })
    expect(added.status).toBe(200)
    const entryOf = (): Promise<{ id: string; visibility: string }[]> =>
      database.libraryEntry.findMany({ where: { address: 'mine.example' }, select: { id: true, visibility: true } })
    expect(await entryOf()).toEqual([expect.objectContaining({ visibility: 'pending' })])

    await call(ANN, 'POST', `/bots/${bot.id}/sources/marks`, { kind: 'outlet', address: 'mine.example', private: true })
    const priv = await entryOf()
    expect(priv).toEqual([expect.objectContaining({ visibility: 'private' })])

    await call(ANN, 'POST', `/bots/${bot.id}/sources/marks`, {
      kind: 'outlet',
      address: 'mine.example',
      private: false
    })
    const after = await entryOf()
    expect(after.map(({ visibility }) => visibility).sort()).toEqual(['pending', 'private'])
    const uses = await database.libraryUse.findMany({ where: { botId: bot.id } })
    expect(uses).toEqual([
      expect.objectContaining({ entryId: after.find(({ visibility }) => visibility === 'pending')?.id, private: false })
    ])
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
  })

  it('makes a version of the bot for a site added or taken away by hand and for its mark, and tells of the sites that the service added by itself (I-202)', async () => {
    const bot = await create(ANN)
    const versions = async (): Promise<{ version: number; author: string; changes: string[] }[]> =>
      database.botVersion.findMany({
        where: { botId: bot.id },
        orderBy: { version: 'asc' },
        select: { version: true, author: true, changes: true }
      })
    const site = { kind: 'outlet', address: 'mine.example', name: 'Mine', private: false } as const

    await call(ANN, 'POST', `/bots/${bot.id}/sources`, site)
    await call(ANN, 'POST', `/bots/${bot.id}/sources`, site)
    await call(ANN, 'POST', `/bots/${bot.id}/sources/marks`, { kind: 'outlet', address: 'mine.example', private: true })
    await call(ANN, 'POST', `/bots/${bot.id}/sources/removals`, { kind: 'outlet', address: 'mine.example' })

    expect(await versions()).toEqual([
      { version: 1, author: 'user', changes: [] },
      { version: 2, author: 'user', changes: ['sources'] },
      { version: 3, author: 'user', changes: ['sources'] },
      { version: 4, author: 'user', changes: ['sources'] }
    ])
    // Sites found by a run are the service's version, and the card of the cabinet reads them
    const run = crypto.randomUUID()
    const at = new Date('2026-12-25T10:00:00Z')
    const entry = await database.libraryEntry.create({
      data: {
        id: crypto.randomUUID(),
        kind: 'outlet',
        address: 'found.example',
        name: 'found.example',
        visibility: 'pending',
        createdAt: at,
        updatedAt: at
      }
    })
    await database.libraryUse.create({
      data: { botId: bot.id, entryId: entry.id, found: true, foundByRun: run, createdAt: at }
    })
    await app.get<Bots>(BOTS).changeSources(bot.id, 'service', {})

    const told = await call(ANN, 'GET', `/bots/${bot.id}/sources/automatic`)
    expect(automaticSourcesSchema.parse(told.body)).toEqual({
      changes: [
        {
          version: 5,
          at: expect.any(String) as string,
          // The run is named while it is there; this one was never made
          added: [{ kind: 'outlet', address: 'found.example', runId: null }],
          removed: []
        }
      ]
    })
    // A page that read the bot at version 4 saves over the version of the service, and the found site stays
    const saved = await call(ANN, 'PUT', `/bots/${bot.id}`, {
      version: 4,
      configuration: { ...bot.configuration, itemLimit: 7 }
    })
    expect(saved.status).toBe(200)
    expect(botSchema.parse(saved.body).version).toBe(6)
    expect((await versions()).at(-1)).toEqual({ version: 6, author: 'user', changes: ['settings'] })
    expect((await call(BOB, 'GET', `/bots/${bot.id}/sources/automatic`)).status).toBe(404)
    expect((await call(null, 'GET', `/bots/${bot.id}/sources/automatic`)).status).toBe(401)
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
  })

  it('names nobody of a bot published anonymously: not the name, not the account, and the owner is told what it shows', async () => {
    const bot = await create(ANN)
    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true, anonymous: true })

    const read = await call(null, 'GET', `/bots-library/bots/${bot.id}`)

    expect(publicBotSchema.parse(read.body).author).toBeNull()
    for (const word of ['Ann', 'ann@', ANN.id, 'avatar']) expect(read.text).not.toContain(word)
    expect(botProfileSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}/profile`)).body).anonymous).toBe(true)
  })

  it('does not tie two bots of one author when both are anonymous: nothing of them is the same but what the bots have alike', async () => {
    const first = await create(ANN)
    const second = await create(ANN)
    for (const bot of [first, second])
      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true, anonymous: true })

    const [one, two] = await Promise.all(
      [first, second].map(async ({ id }) =>
        publicBotSchema.parse((await call(null, 'GET', `/bots-library/bots/${id}`)).body)
      )
    )

    expect(one?.author).toBeNull()
    expect(two?.author).toBeNull()
    expect(JSON.stringify(one)).not.toContain(ANN.id)
    expect(JSON.stringify(two)).not.toContain(ANN.id)
  })

  it('asks a user with no name for one, and lets them publish anonymously instead; an email never takes its place', async () => {
    const bot = await create(ANN)
    await database.user.update({ where: { id: ANN.id }, data: { name: null } })

    const refused = await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })

    expect(refused.status).toBe(422)
    expect(apiErrorSchema.parse(refused.body).code).toBe(API_ERROR_CODE.AuthorNameMissing)
    expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true, anonymous: true })).status).toBe(200)
    expect(publicBotSchema.parse((await call(null, 'GET', `/bots-library/bots/${bot.id}`)).body).author).toBeNull()
  })

  it('takes a bot out at once when its user switches it off, and when it is deleted', async () => {
    const bot = await create(ANN)
    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })
    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: false })
    expect((await call(null, 'GET', `/bots-library/bots/${bot.id}`)).status).toBe(404)

    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })
    expect((await call(null, 'GET', `/bots-library/bots/${bot.id}`)).status).toBe(200)
    await call(ANN, 'DELETE', `/bots/${bot.id}`)
    expect((await call(null, 'GET', `/bots-library/bots/${bot.id}`)).status).toBe(404)
  })

  it('tells a user whose bot an admin blocked, or whose right was taken, why they cannot publish, and still lets them edit', async () => {
    const bot = await create(ANN)
    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { description: 'mine' })
    await database.botProfile.update({
      where: { botId: bot.id },
      data: { blockedAt: new Date(), blockedReason: 'Spam' }
    })

    const refused = await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })

    expect(refused.status).toBe(403)
    expect(apiErrorSchema.parse(refused.body)).toMatchObject({ code: API_ERROR_CODE.PublishRefused })
    expect(refused.text).toContain('Spam')
    expect(
      botProfileSchema.parse((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { description: 'still mine' })).body)
    ).toMatchObject({
      blocked: true,
      blockedReason: 'Spam',
      blockedBy: 'bot-blocked',
      description: 'still mine'
    })

    await database.botProfile.update({ where: { botId: bot.id }, data: { blockedAt: null, blockedReason: null } })
    await database.user.update({ where: { id: ANN.id }, data: { mayPublish: false, publishDeniedReason: 'Abuse' } })
    const denied = await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })
    expect(denied.status).toBe(403)
    expect(denied.text).toContain('Abuse')
  })

  it('hides a published bot when its review has not approved it', async () => {
    const bot = await create(ANN)
    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })
    await database.botProfile.update({ where: { botId: bot.id }, data: { review: 'waiting' } })

    expect((await call(null, 'GET', `/bots-library/bots/${bot.id}`)).status).toBe(404)
    expect(botProfileSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}/profile`)).body)).toMatchObject({
      published: true,
      public: false,
      review: 'waiting'
    })
  })

  it('stores the tags key with every bot it saves, empty or not, which the version before it refuses to read', async () => {
    const bot = await create(ANN)
    const stored = await database.botVersion.findFirstOrThrow({ where: { botId: bot.id } })

    expect(stored.configuration).toMatchObject({ tags: ['News', 'Ukraine'] })
    const plain = botSchema.parse(
      (
        await call(ANN, 'POST', '/bots', {
          name: 'Plain',
          configuration: { ...owner, language: 'uk', timeZone: 'Europe/Kyiv' }
        })
      ).body
    )
    expect((await database.botVersion.findFirstOrThrow({ where: { botId: plain.id } })).configuration).toMatchObject({
      tags: []
    })
  })

  it('refuses a bot saved with more tags than the limit, or a tag twice in two cases', async () => {
    const bot = await create(ANN)
    const save = (tags: string[]): Promise<{ status: number }> =>
      call(ANN, 'PUT', `/bots/${bot.id}`, {
        version: 1,
        configuration: { ...withTags, language: 'uk', timeZone: 'Europe/Kyiv', tags }
      })

    expect((await save(['a', 'A'])).status).toBe(400)
    expect((await save(Array.from({ length: 11 }, (_tag, index) => `t${String(index)}`))).status).toBe(400)
    expect((await save(['Sport'])).status).toBe(200)
    expect((await database.bot.findUniqueOrThrow({ where: { id: bot.id } })).tagKeys).toEqual(['sport'])
  })

  describe('the runs of a public bot (task 25.4)', () => {
    const runAt = new Date('2026-12-23T08:30:00Z')
    const addRun = async (
      botId: string,
      change: { trigger?: string; state?: string; delivery?: string; body?: string }
    ): Promise<void> => {
      const runId = crypto.randomUUID()
      await database.run.create({
        data: {
          id: runId,
          botId,
          userId: ANN.id,
          botVersion: 1,
          trigger: change.trigger ?? 'scheduled',
          state: change.state ?? 'published',
          stages: {},
          createdAt: runAt,
          updatedAt: runAt
        }
      })
      await database.delivery.create({
        data: {
          runId,
          destinationId: 'main',
          botId,
          chat: '@owner_channel',
          messages: [{ kind: 'text', body: change.body ?? 'A post', id: 1 }],
          state: change.delivery ?? 'delivered',
          createdAt: runAt,
          updatedAt: runAt
        }
      })
    }

    it('are open to everyone, never cached, and hold the posts that a channel got and nothing of the channel', async () => {
      const bot = await create(ANN)
      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })
      await addRun(bot.id, {
        body: '<b>Prices</b> <a href="https://t.me/owner_channel/5">post</a> <a href="https://news.example/a?id=1">more</a> @owner_channel'
      })
      await addRun(bot.id, { trigger: 'preview' })
      await addRun(bot.id, { trigger: 'test' })
      await addRun(bot.id, { state: 'awaiting_review' })
      await addRun(bot.id, { delivery: 'deleted' })

      for (const visitor of [null, BOB, ANN]) {
        const read = await call(visitor, 'GET', `/bots-library/bots/${bot.id}/runs`)

        expect(read.status).toBe(200)
        expect(read.headers.get('cache-control')).toBe('no-store')
        expect(publicBotRunsSchema.parse(read.body).runs).toEqual([
          {
            day: '2026-12-23T00:00:00.000Z',
            found: 0,
            taken: 0,
            post: ['<b>Prices</b> post <a href="https://news.example/a?id=1">more</a> [hidden]'],
            earlier: false
          }
        ])
        for (const word of NEVER) expect(read.text).not.toContain(word)
      }
      expect(publicBotSchema.parse((await call(null, 'GET', `/bots-library/bots/${bot.id}`)).body).lastRunAt).toBe(
        '2026-12-23T00:00:00.000Z'
      )
    })

    it('are read by the owner of a bot that is not public yet, for the preview of its page, and by no one else', async () => {
      const bot = await create(ANN)
      await addRun(bot.id, { body: 'Post to @owner_channel' })

      const read = await call(ANN, 'GET', `/bots/${bot.id}/profile/preview/runs`)

      expect(read.status).toBe(200)
      expect(publicBotRunsSchema.parse(read.body).runs).toHaveLength(1)
      for (const word of NEVER) expect(read.text).not.toContain(word)
      expect((await call(BOB, 'GET', `/bots/${bot.id}/profile/preview/runs`)).status).toBe(404)
      expect((await call(null, 'GET', `/bots/${bot.id}/profile/preview/runs`)).status).toBe(401)
    })

    it('are not found for a bot that is not public, for its owner too, nor for an id that is none', async () => {
      const bot = await create(ANN)
      await addRun(bot.id, {})

      for (const visitor of [null, ANN]) {
        expect((await call(visitor, 'GET', `/bots-library/bots/${bot.id}/runs`)).status).toBe(404)
      }
      expect((await call(null, 'GET', '/bots-library/bots/not-an-id/runs')).status).toBe(404)
      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })
      await database.botProfile.update({ where: { botId: bot.id }, data: { blockedAt: new Date() } })
      expect((await call(null, 'GET', `/bots-library/bots/${bot.id}/runs`)).status).toBe(404)
    })
  })

  describe('the list (task 25.3)', () => {
    const search = (body: unknown, user: SignedInUser | null = null): ReturnType<typeof call> =>
      call(user, 'POST', '/bots-library/search', body)

    it('lists the public bots to everyone, as cards with nothing of the author or the settings, and never caches the answer', async () => {
      const bot = await create(ANN)
      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, {
        published: true,
        description: 'Daily news at https://t.me/own?k=KEY'
      })
      const hidden = await create(BOB)
      await call(BOB, 'PUT', `/bots/${hidden.id}/profile`, { description: 'Not published' })

      for (const visitor of [null, BOB, ANN]) {
        const answer = await search({}, visitor)
        const page = libraryPageSchema.parse(answer.body)

        expect(answer.status).toBe(200)
        expect(answer.headers.get('cache-control')).toBe('no-store')
        expect(page.cards).toEqual([
          {
            id: bot.id,
            name: 'News',
            tags: ['News', 'Ukraine'],
            description: 'Daily news at https://t.me/own?k=KEY',
            language: 'uk',
            image: null,
            coverImage: null,
            coverColor: null,
            lastRunDay: null,
            likes: 0,
            promoted: false
          }
        ])
        expect(page).toMatchObject({ total: 1, page: 1 })
        expect(page.tags).toEqual([
          { tag: 'news', count: 1 },
          { tag: 'ukraine', count: 1 }
        ])
        for (const word of [...NEVER, 'Ann Smith', 'ann@example.com', ANN.id]) {
          expect(answer.text).not.toContain(word)
        }
      }
    })

    it('searches by the words, the tags and the language, and takes a bot out when it is switched off', async () => {
      const bot = await create(ANN)
      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })

      expect(libraryPageSchema.parse((await search({ text: 'new' })).body).total).toBe(1)
      expect(libraryPageSchema.parse((await search({ tags: ['ukraine'] })).body).total).toBe(1)
      expect(libraryPageSchema.parse((await search({ tags: ['ukraine', 'sport'] })).body).total).toBe(0)
      expect(libraryPageSchema.parse((await search({ language: 'en' })).body).total).toBe(0)

      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: false })

      const page = libraryPageSchema.parse((await search({ text: 'new' })).body)
      expect(page).toMatchObject({ cards: [], total: 0, tags: [], languages: [] })
    })

    it('refuses a search that is not one', async () => {
      for (const body of [
        { page: 0 },
        { order: 'random' },
        { language: 'ja' },
        { text: 'x'.repeat(101) },
        { extra: 1 }
      ]) {
        expect((await search(body)).status).toBe(400)
      }
    })
  })

  describe('a bot in the library is a snapshot, which changes only when its user presses "Update in the library" (I-199)', () => {
    const profileOf = async (user: SignedInUser, bot: Bot): Promise<ReturnType<typeof botProfileSchema.parse>> =>
      botProfileSchema.parse((await call(user, 'GET', `/bots/${bot.id}/profile`)).body)
    const publicOf = async (bot: Bot): Promise<ReturnType<typeof publicBotSchema.parse>> =>
      publicBotSchema.parse((await call(null, 'GET', `/bots-library/bots/${bot.id}`)).body)
    const save = async (user: SignedInUser, bot: Bot, change: Record<string, unknown>, name?: string): Promise<Bot> => {
      const current = botSchema.parse((await call(user, 'GET', `/bots/${bot.id}`)).body)
      return botSchema.parse(
        (
          await call(user, 'PUT', `/bots/${bot.id}`, {
            version: current.version,
            ...(name !== undefined && { name }),
            configuration: { ...current.configuration, ...change }
          })
        ).body
      )
    }
    const found = async (text: string): Promise<number> =>
      libraryPageSchema.parse(
        (await call(null, 'POST', '/bots-library/search', { text, tags: [], order: 'newest', page: 1 })).body
      ).total

    it('changes no open route when the bot is saved, renamed or its profile is edited, and all of them when the user updates it', async () => {
      const bot = await create(ANN)
      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true, description: 'Old words' })
      expect((await profileOf(ANN, bot)).snapshot.differences).toEqual([])

      await save(ANN, bot, { tags: ['Weather'], description: 'Brand new thing the bot gathers' }, 'A new name')
      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { description: 'New words', coverColor: 'teal' })

      expect(await publicOf(bot)).toMatchObject({ name: 'News', tags: ['News', 'Ukraine'], description: 'Old words' })
      expect((await publicOf(bot)).settings.gathers).not.toContain('Brand new')
      expect(await found('weather')).toBe(0)
      expect(await found('new name')).toBe(0)
      expect(await found('new words')).toBe(0)
      expect(await found('old words')).toBe(1)
      expect((await call(null, 'GET', '/bots-library/landing/uk')).text).not.toContain('A new name')
      expect((await profileOf(ANN, bot)).snapshot.differences).toEqual([
        'name',
        'tags',
        'description',
        'cover',
        'gathers'
      ])
      expect((await profileOf(ANN, bot)).description).toBe('New words')

      const pressed = await call(ANN, 'POST', `/bots/${bot.id}/profile/snapshot`)

      expect(pressed.status).toBe(200)
      expect(botProfileSchema.parse(pressed.body).snapshot.differences).toEqual([])
      expect(await publicOf(bot)).toMatchObject({ name: 'A new name', tags: ['Weather'], description: 'New words' })
      expect(await found('weather')).toBe(1)
      expect(await found('old words')).toBe(0)
    })

    it('says nothing is to be updated for a save that changes nothing the public sees', async () => {
      const bot = await create(ANN)
      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })

      await save(ANN, bot, { reviewBeforePublishing: true })

      expect((await profileOf(ANN, bot)).snapshot.differences).toEqual([])
    })

    it('holds at once what is not in the snapshot: the naming, the history, the taking out and the deleting of the bot', async () => {
      const bot = await create(ANN)
      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })
      expect((await publicOf(bot)).author).toMatchObject({ name: 'Ann Smith' })

      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { anonymous: true })
      expect((await publicOf(bot)).author).toBeNull()
      const hidden = await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { hideRuns: true })
      expect(botProfileSchema.parse(hidden.body)).toMatchObject({ hideRuns: true })
      expect(publicBotRunsSchema.parse((await call(null, 'GET', `/bots-library/bots/${bot.id}/runs`)).body)).toEqual({
        runs: [],
        hidden: true
      })

      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: false })
      expect((await call(null, 'GET', `/bots-library/bots/${bot.id}`)).status).toBe(404)
      expect(await database.botSnapshot.count({ where: { botId: bot.id } })).toBe(0)
    })

    it('keeps the update by itself on by default, and switches it off and on by the profile route, which holds with no new snapshot (I-203)', async () => {
      const bot = await create(ANN)
      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })
      expect(await profileOf(ANN, bot)).toMatchObject({ autoUpdate: true })
      const snapshots = (): Promise<number> => database.botSnapshot.count({ where: { botId: bot.id } })
      const before = await snapshots()

      const off = await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { autoUpdate: false })
      expect(botProfileSchema.parse(off.body)).toMatchObject({ autoUpdate: false })
      expect(await profileOf(ANN, bot)).toMatchObject({ autoUpdate: false })
      const on = await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { autoUpdate: true })
      expect(botProfileSchema.parse(on.body)).toMatchObject({ autoUpdate: true })

      // Nothing waited, so no snapshot was made by the switch; a value that is no boolean is refused
      expect(await snapshots()).toBe(before)
      expect((await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { autoUpdate: 'yes' })).status).toBe(400)
    })

    it('refuses an update of a bot that is not in the library, of another user’s bot and of an id that is none', async () => {
      const bot = await create(ANN)

      const notPublished = await call(ANN, 'POST', `/bots/${bot.id}/profile/snapshot`)
      expect(notPublished.status).toBe(409)
      expect(apiErrorSchema.parse(notPublished.body).code).toBe(API_ERROR_CODE.BotNotPublished)
      expect((await call(BOB, 'POST', `/bots/${bot.id}/profile/snapshot`)).status).toBe(404)
      expect((await call(ANN, 'POST', '/bots/not-an-id/profile/snapshot')).status).toBe(404)
      expect((await call(null, 'POST', `/bots/${bot.id}/profile/snapshot`)).status).toBe(401)
    })

    it('refuses a second press while an update waits for an admin, takes the update back by its route, and frees the button (I-211)', async () => {
      await database.botReviewSettings.upsert({
        where: { id: 1 },
        create: { id: 1, unpaidUpdates: true, updatedAt: new Date() },
        update: { unpaidUpdates: true }
      })
      try {
        const bot = await create(ANN)
        await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })
        await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { description: 'New words' })

        const waits = await call(ANN, 'POST', `/bots/${bot.id}/profile/snapshot`)
        expect(waits.status).toBe(200)
        expect(botProfileSchema.parse(waits.body).snapshot).toMatchObject({ locked: true, differences: [] })

        const second = await call(ANN, 'POST', `/bots/${bot.id}/profile/snapshot`)
        expect(second.status).toBe(409)
        expect(apiErrorSchema.parse(second.body).code).toBe(API_ERROR_CODE.UpdateWaiting)
        expect(await database.botSnapshot.count({ where: { botId: bot.id, status: 'waiting' } })).toBe(1)
        expect((await call(BOB, 'DELETE', `/bots/${bot.id}/profile/snapshot`)).status).toBe(404)
        expect((await call(null, 'DELETE', `/bots/${bot.id}/profile/snapshot`)).status).toBe(401)

        const taken = await call(ANN, 'DELETE', `/bots/${bot.id}/profile/snapshot`)
        expect(taken.status).toBe(200)
        expect(botProfileSchema.parse(taken.body)).toMatchObject({
          description: 'New words',
          snapshot: { locked: false, waitingAt: null, differences: ['description'] }
        })
        expect(await publicOf(bot)).toMatchObject({ description: '' })
        const again = await call(ANN, 'DELETE', `/bots/${bot.id}/profile/snapshot`)
        expect(again.status).toBe(409)
        expect(apiErrorSchema.parse(again.body).code).toBe(API_ERROR_CODE.NoUpdateWaiting)
        expect((await call(ANN, 'POST', `/bots/${bot.id}/profile/snapshot`)).status).toBe(200)
      } finally {
        await database.botReviewSettings.deleteMany()
      }
    })

    it('copies the snapshot and not the bot', async () => {
      const bot = await create(ANN)
      await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })
      await save(ANN, bot, { tags: ['Weather'] }, 'Changed name')

      const made = await call(BOB, 'POST', `/bots-library/bots/${bot.id}/copy`, {})

      expect(made.status).toBe(200)
      const copy = botSchema.parse((await call(BOB, 'GET', `/bots/${(made.body as { botId: string }).botId}`)).body)
      expect(copy.name).toBe('News')
      expect(copy.configuration.tags).toEqual(['News', 'Ukraine'])
    })
  })
})
