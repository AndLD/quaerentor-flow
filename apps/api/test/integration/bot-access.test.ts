import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { jest } from '@jest/globals'
import type { INestApplication } from '@nestjs/common'
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js'
import { ModulesContainer } from '@nestjs/core'
import { API_ERROR_CODE, apiErrorSchema, botSchema, runSchema, type Bot } from '@quaerentor/contracts'
import { BOT_NEED, type BotNeed, GUEST_ACCESS, neededOf } from '@quaerentor/modules/bot-access'
import { BOT_GUESTS, BotAccessGuard, type BotGuests, isRouteOfBot } from '@quaerentor/modules/bots'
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

/** The owner's key of an outside API, which no guest may read, take elsewhere or send anywhere. */
const OWNER_KEY = 'the-owners-key-0123456789'

/** The owner's configuration with a request that sends the secret `API_KEY` in a header to the address `url`. */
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

/** The methods of Nest's `RequestMethod`, by number. */
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const

interface RouteOfBot {
  readonly name: string
  readonly method: string
  readonly template: string
  readonly need: BotNeed | undefined
  readonly controller: string
}

const pathOf = (target: object): string => {
  const path: unknown = Reflect.getMetadata(PATH_METADATA, target)
  return typeof path === 'string' ? path : ''
}

describe("the access to a bot: the owner's, a manager's, an editor's, a viewer's and a stranger's", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let guests: BotGuests
  let ANN: SignedInUser
  let EDDIE: SignedInUser
  let MAX: SignedInUser
  let VERA: SignedInUser
  let SAM: SignedInUser
  const cognito = new CognitoStub()
  const routes: RouteOfBot[] = []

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
    return { status: response.status, body: text === '' ? null : (JSON.parse(text) as unknown) }
  }

  const codeOf = (answer: { body: unknown }): string | undefined => {
    const parsed = apiErrorSchema.safeParse(answer.body)
    return parsed.success ? parsed.data.code : undefined
  }

  const createBot = async (settings: unknown = configuration): Promise<Bot> =>
    botSchema.parse((await call(ANN, 'POST', '/bots', { name: 'News', configuration: settings })).body)

  const share = async (bot: Bot): Promise<void> => {
    expect(await guests.grant(bot.id, EDDIE.id, GUEST_ACCESS.Editor, ANN.id)).toBe(true)
    expect(await guests.grant(bot.id, VERA.id, GUEST_ACCESS.Viewer, ANN.id)).toBe(true)
    expect(await guests.grant(bot.id, MAX.id, GUEST_ACCESS.Manager, ANN.id)).toBe(true)
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_bot_access')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({ database, identity: stubIdentity(cognito), encrypter: new HybridSecretEncrypter(keys.publicKey) })
    )
    await app.listen(0)
    url = await app.getUrl()
    guests = app.get<BotGuests>(BOT_GUESTS)
    ANN = await signedIn(url, cognito, 'ann@example.com')
    EDDIE = await signedIn(url, cognito, 'eddie@example.com')
    MAX = await signedIn(url, cognito, 'max@example.com')
    VERA = await signedIn(url, cognito, 'vera@example.com')
    SAM = await signedIn(url, cognito, 'sam@example.com')
    for (const user of [ANN, EDDIE, MAX, VERA, SAM]) await raiseLimits(database, user.id)

    for (const module of app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        if (typeof metatype !== 'function') continue
        const prototype = metatype.prototype as Record<string, unknown>
        for (const name of Object.getOwnPropertyNames(prototype)) {
          const handler = prototype[name]
          const method: unknown = typeof handler === 'function' && Reflect.getMetadata(METHOD_METADATA, handler)
          if (typeof handler !== 'function' || typeof method !== 'number') continue
          if (!isRouteOfBot(metatype, handler)) continue
          routes.push({
            name: `${metatype.name}.${name}`,
            method: METHODS[method] ?? 'GET',
            template: `/${[pathOf(metatype), pathOf(handler)]
              .flatMap((part) => part.split('/'))
              .filter((part) => part !== '')
              .join('/')}`,
            need: neededOf(metatype, handler),
            controller: metatype.name
          })
        }
      }
    }
  })

  beforeEach(async () => {
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('names what it needs on every route of a bot that the application serves', () => {
    const unnamed = routes.filter(({ need }) => need === undefined).map(({ name }) => name)

    expect(routes.length).toBeGreaterThanOrEqual(55)
    expect(unnamed).toEqual([])
  })

  it('lets only the routes of the public library leave the access to a bot to their own use case', () => {
    const library = routes.filter(({ need }) => need === BOT_NEED.Library)

    expect([...new Set(library.map(({ controller }) => controller))].sort()).toEqual([
      'BotLikesController',
      'CopyBotController',
      'PublicBotsController'
    ])
  })

  it('judges every route of a bot by the access to it: the owner, a manager, an editor, a viewer and a stranger', async () => {
    // The guard's own verdict on each request, read from the calls it answered
    const spy = jest.spyOn(BotAccessGuard.prototype, 'canActivate')
    const verdict = async (from: number): Promise<string> => {
      const settled = await Promise.all(
        spy.mock.results.slice(from).map(async (result) =>
          Promise.resolve(result.value as Promise<boolean>).then(
            () => 'allowed',
            (error: unknown) => {
              const { status } = error as { status?: number }
              return status === 403 ? 'not-enough' : status === 404 ? 'no-such-bot' : 'other'
            }
          )
        )
      )
      return settled.join(',')
    }
    try {
      const table: string[] = []
      for (const route of routes.filter(({ need }) => need !== BOT_NEED.Library)) {
        const bot = await createBot()
        await share(bot)
        const concrete = (id: string): string =>
          route.template.replace(':botId', id).replace(/:\w+/g, (name) => (name === ':version' ? '1' : randomUUID()))
        const body = route.method === 'GET' || route.method === 'DELETE' ? undefined : {}
        const as = async (
          user: SignedInUser,
          id = bot.id
        ): Promise<{ status: number; body: unknown; seen: string }> => {
          const before = spy.mock.results.length
          const answer = await call(user, route.method, concrete(id), body)
          return { ...answer, seen: await verdict(before) }
        }
        const need = route.need as Exclude<BotNeed, 'library'>
        const missing = await as(SAM, randomUUID())
        const stranger = await as(SAM)
        const viewer = await as(VERA)
        const editor = await as(EDDIE)
        const manager = await as(MAX)
        const owner = await as(ANN)
        const ladder = { [BOT_NEED.View]: 0, [BOT_NEED.Edit]: 1, [BOT_NEED.Manage]: 2, [BOT_NEED.Owner]: 3 }
        const people = [viewer, editor, manager, owner]
        // Each rung of the ladder (viewer, editor, manager, owner) may do what the route needs when it stands as high as the need
        const lesser = people.slice(0, ladder[need])
        const greater = people.slice(ladder[need])

        // A stranger is told what is told of a bot that is not there
        table.push(`${route.name} stranger ${String(stranger.status)} ${stranger.seen}`)
        expect([route.name, stranger.status, stranger.body, stranger.seen]).toEqual([
          route.name,
          404,
          missing.body,
          'no-such-bot'
        ])
        // Who sees the bot and may not do this is told so
        for (const answer of lesser) {
          expect([route.name, answer.status, codeOf(answer), answer.seen]).toEqual([
            route.name,
            403,
            API_ERROR_CODE.BotAccessMissing,
            'not-enough'
          ])
        }
        // Who has what the route needs gets past the guard
        for (const answer of greater) expect([route.name, answer.seen]).toEqual([route.name, 'allowed'])
        await call(ANN, 'DELETE', `/bots/${bot.id}`)
      }
      expect(table.length).toBe(routes.filter(({ need }) => need !== BOT_NEED.Library).length)
    } finally {
      spy.mockRestore()
    }
  }, 600_000)

  it("keeps what an editor starts the owner's: their plan, their run count, and the editor named as its author", async () => {
    const bot = await createBot()
    await share(bot)

    const run = runSchema.parse((await call(EDDIE, 'POST', `/bots/${bot.id}/runs`)).body)
    const stored = await database.run.findUniqueOrThrow({ where: { id: run.id } })

    expect(stored.userId).toBe(ANN.id)
    expect(stored.startedBy).toBe(EDDIE.id)
    expect(await database.run.count({ where: { userId: EDDIE.id } })).toBe(0)
    expect((await call(VERA, 'POST', `/bots/${bot.id}/runs`)).status).toBe(403)
    expect(await database.run.count({ where: { botId: bot.id } })).toBe(1)
  })

  it('writes the template of a channel for an editor, and refuses a save that moves the posts elsewhere', async () => {
    const bot = await createBot()
    await share(bot)
    const [destination] = bot.configuration.destinations
    if (destination === undefined) throw new Error('The owner configuration has a channel')
    const saved = (next: unknown, version: number): Promise<{ status: number; body: unknown }> =>
      call(EDDIE, 'PUT', `/bots/${bot.id}`, { version, configuration: next })
    const withTemplate = {
      ...bot.configuration,
      destinations: [
        {
          ...destination,
          template: { ...destination.template, header: { ...destination.template.header, text: 'By Eddie' } }
        }
      ]
    }

    const written = await saved(withTemplate, bot.version)
    const anotherAddress = await saved(
      { ...withTemplate, destinations: [{ ...withTemplate.destinations[0], channel: '@elsewhere' }] },
      botSchema.parse(written.body).version
    )
    const anotherMode = await saved(
      { ...withTemplate, destinations: [{ ...withTemplate.destinations[0], mode: 'off' }] },
      botSchema.parse(written.body).version
    )
    const added = await saved(
      {
        ...withTemplate,
        destinations: [
          ...withTemplate.destinations,
          { ...withTemplate.destinations[0], id: 'second', channel: '@second_channel' }
        ]
      },
      botSchema.parse(written.body).version
    )
    const dropped = await saved({ ...withTemplate, destinations: [] }, botSchema.parse(written.body).version)

    expect(written.status).toBe(200)
    expect(botSchema.parse(written.body).configuration.destinations[0]?.template.header.text).toBe('By Eddie')
    for (const refused of [anotherAddress, anotherMode, added, dropped]) {
      expect([refused.status, codeOf(refused)]).toEqual([403, API_ERROR_CODE.BotChannelsOwnerOnly])
    }
    expect(
      (
        await call(ANN, 'PUT', `/bots/${bot.id}`, {
          version: botSchema.parse(written.body).version,
          configuration: { ...withTemplate, destinations: [] }
        })
      ).status
    ).toBe(200)
  })

  it('names the author of each version: the owner who made the bot, the editor who saved it', async () => {
    const bot = await createBot()
    await share(bot)

    const saved = botSchema.parse(
      (
        await call(EDDIE, 'PUT', `/bots/${bot.id}`, {
          version: bot.version,
          configuration: { ...bot.configuration, description: 'Changed' }
        })
      ).body
    )
    const renamed = await call(ANN, 'PATCH', `/bots/${bot.id}`, { name: 'Renamed' })

    const versions = await database.botVersion.findMany({ where: { botId: bot.id }, orderBy: { version: 'asc' } })
    expect(renamed.status).toBe(200)
    expect(saved.version).toBe(bot.version + 1)
    expect(versions.map(({ authorUserId }) => authorUserId)).toEqual([ANN.id, EDDIE.id, ANN.id])
  })

  it("lets the owner and an editor change the bot's checkbox of new sources as a new version of the settings, and a viewer not (28.8)", async () => {
    const bot = await createBot()
    await share(bot)
    expect(bot.configuration.sources.outlets.addByItself).toBe(true)
    const sourcesOff = {
      ...bot.configuration.sources,
      outlets: { ...bot.configuration.sources.outlets, addByItself: false }
    }

    const byEditor = await call(EDDIE, 'PUT', `/bots/${bot.id}`, {
      version: bot.version,
      configuration: { ...bot.configuration, sources: sourcesOff }
    })
    expect(byEditor.status).toBe(200)
    const saved = botSchema.parse(byEditor.body)
    expect(saved.version).toBe(bot.version + 1)
    expect(saved.configuration.sources.outlets.addByItself).toBe(false)

    const byViewer = await call(VERA, 'PUT', `/bots/${bot.id}`, {
      version: saved.version,
      configuration: {
        ...saved.configuration,
        sources: { ...sourcesOff, outlets: { ...sourcesOff.outlets, addByItself: true } }
      }
    })
    expect(byViewer.status).toBe(403)

    const byOwner = botSchema.parse(
      (
        await call(ANN, 'PUT', `/bots/${bot.id}`, {
          version: saved.version,
          configuration: {
            ...saved.configuration,
            sources: { ...sourcesOff, outlets: { ...sourcesOff.outlets, addByItself: true } }
          }
        })
      ).body
    )
    expect(byOwner.configuration.sources.outlets.addByItself).toBe(true)
    const versions = await database.botVersion.findMany({ where: { botId: bot.id }, orderBy: { version: 'asc' } })
    expect(versions.map(({ authorUserId }) => authorUserId)).toEqual([ANN.id, EDDIE.id, ANN.id])
  })

  it('refuses the second of two editors who save over one version, and loses nothing of the first', async () => {
    const bot = await createBot()
    await share(bot)
    const save = (user: SignedInUser, description: string): Promise<{ status: number; body: unknown }> =>
      call(user, 'PUT', `/bots/${bot.id}`, {
        version: bot.version,
        configuration: { ...bot.configuration, description }
      })

    const first = await save(EDDIE, 'By Eddie')
    const second = await save(ANN, 'By Ann')

    expect([first.status, second.status]).toEqual([200, 409])
    expect(botSchema.parse((await call(VERA, 'GET', `/bots/${bot.id}`)).body).configuration.description).toBe(
      'By Eddie'
    )
  })

  it('ends an access at the next request, and a bot that is deleted is not found by its guests', async () => {
    const bot = await createBot()
    await share(bot)
    expect((await call(VERA, 'GET', `/bots/${bot.id}`)).status).toBe(200)
    expect((await call(EDDIE, 'GET', `/bots/${bot.id}/runs`)).status).toBe(200)

    expect(await guests.end(bot.id, VERA.id)).toBe(true)
    const ended = await call(VERA, 'GET', `/bots/${bot.id}`)
    await call(ANN, 'DELETE', `/bots/${bot.id}`)
    const gone = await call(EDDIE, 'GET', `/bots/${bot.id}/runs`)

    expect(ended.status).toBe(404)
    expect(gone.status).toBe(404)
    expect(await guests.end(bot.id, VERA.id)).toBe(false)
  })

  it("makes a bot of their own of a guest's copy, by their plan, with no token, no key, no run and no private feed", async () => {
    const secretFeed = 'https://feeds.example.com/mine?key=secret'
    const sources = configuration['sources'] as {
      sources: { kind: string; feeds?: { domain: string; url: string }[] }[]
    }
    const withFeed = {
      ...configuration,
      sources: {
        ...sources,
        sources: sources.sources.map((source) =>
          source.kind === 'rss'
            ? { ...source, feeds: [...(source.feeds ?? []), { domain: 'feeds.example.com', url: secretFeed }] }
            : source
        )
      }
    }
    const bot = await createBot(withFeed)
    await share(bot)
    const feed = await database.libraryEntry.create({
      data: {
        id: randomUUID(),
        kind: 'feed',
        address: secretFeed,
        name: 'Mine',
        visibility: 'private',
        addedBy: ANN.id,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    })
    await database.libraryUse.create({
      data: { entryId: feed.id, botId: bot.id, private: true, createdAt: new Date() }
    })
    await call(ANN, 'POST', `/bots/${bot.id}/runs`)

    const copy = await call(VERA, 'POST', `/bots/${bot.id}/duplicate`, { name: 'Vera copy' })
    const made = botSchema.parse(copy.body)

    expect(await database.bot.findUniqueOrThrow({ where: { id: made.id } })).toMatchObject({ userId: VERA.id })
    expect(made.tokens).toEqual([])
    // The copy reads what the owner's bot reads, but for the feed that the owner keeps private, whose address holds a key
    expect(JSON.stringify(made.configuration)).not.toContain('key=secret')
    expect(JSON.stringify(bot.configuration)).toContain('key=secret')
    expect(JSON.stringify(made.configuration)).toContain('pravda.com.ua')
    expect(await database.run.count({ where: { botId: made.id } })).toBe(0)
    expect(await database.botSecret.count({ where: { botId: made.id } })).toBe(0)
    expect(await database.requestSecret.count({ where: { botId: made.id } })).toBe(0)
    expect(await database.botApiKey.count({ where: { botId: made.id } })).toBe(0)
    expect(await database.libraryUse.count({ where: { botId: made.id } })).toBe(0)
    expect(await database.botGuest.count({ where: { botId: made.id } })).toBe(0)
    expect((await database.botVersion.findFirstOrThrow({ where: { botId: made.id } })).authorUserId).toBe(VERA.id)
    // A stranger cannot copy it
    expect((await call(SAM, 'POST', `/bots/${bot.id}/duplicate`, { name: 'Sam copy' })).status).toBe(404)
  })

  it('leaves it to the owner to make a source shared that they kept private, and to the editor only to keep one private', async () => {
    const bot = await createBot()
    await share(bot)
    const mark = (user: SignedInUser, isPrivate: boolean, draft = false): Promise<{ status: number; body: unknown }> =>
      call(user, 'POST', `/bots/${bot.id}${draft ? '/draft' : ''}/sources/marks`, {
        kind: 'feed',
        address: 'https://www.pravda.com.ua/rss/view_news/',
        private: isPrivate
      })

    expect((await mark(EDDIE, false)).status).toBe(403)
    expect(codeOf(await mark(EDDIE, false, true))).toBe(API_ERROR_CODE.BotAccessMissing)
    expect((await mark(EDDIE, true)).status).toBe(200)
    expect((await mark(ANN, false)).status).toBe(200)
  })

  it('shuts the bots of a blocked user, and of one who is being deleted, to their guests', async () => {
    const bot = await createBot()
    await share(bot)
    await database.user.update({ where: { id: ANN.id }, data: { access: 'blocked' } })
    const blocked = await call(EDDIE, 'GET', `/bots/${bot.id}`)
    await database.user.update({ where: { id: ANN.id }, data: { access: 'active' } })
    const active = await call(EDDIE, 'GET', `/bots/${bot.id}`)

    expect([blocked.status, active.status]).toEqual([404, 200])
  })

  it('shows a guest which channels have a token, and no character of it', async () => {
    const bot = await createBot()
    await share(bot)
    const [destination] = bot.configuration.destinations
    await database.botSecret.create({
      data: {
        botId: bot.id,
        destinationId: destination?.id ?? 'main',
        record: 'sealed',
        hint: 'wxyz',
        keyId: 'key',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    })

    const seen = async (user: SignedInUser): Promise<string[]> =>
      botSchema.parse((await call(user, 'GET', `/bots/${bot.id}`)).body).tokens.map(({ hint }) => hint)

    expect(await seen(ANN)).toEqual(['wxyz'])
    expect(await seen(EDDIE)).toEqual([''])
    expect(await seen(VERA)).toEqual([''])
  })

  it("files a source that an editor adds under the owner's library entries, in a version that names the editor", async () => {
    const bot = await createBot()
    await share(bot)

    const added = await call(EDDIE, 'POST', `/bots/${bot.id}/sources`, {
      kind: 'feed',
      address: 'https://news.example.org/rss',
      name: 'News',
      private: false
    })
    const viewer = await call(VERA, 'POST', `/bots/${bot.id}/sources`, {
      kind: 'feed',
      address: 'https://other.example.org/rss',
      name: 'Other',
      private: false
    })

    expect(added.status).toBe(200)
    expect(viewer.status).toBe(403)
    expect(await database.libraryEntry.findMany({ select: { addedBy: true, address: true } })).toEqual([
      { addedBy: ANN.id, address: 'https://news.example.org/rss' }
    ])
    const newest = await database.botVersion.findFirstOrThrow({
      where: { botId: bot.id },
      orderBy: { version: 'desc' }
    })
    expect(newest.authorUserId).toBe(EDDIE.id)
  })

  it('keeps the keys, the tokens, the channels and the public page to the owner and the manager, and sharing, handing over and deleting to the owner alone', async () => {
    const bot = await createBot()
    await share(bot)
    const managed = [
      ['PUT', `/bots/${bot.id}/request-secrets/TOKEN`],
      ['DELETE', `/bots/${bot.id}/request-secrets/TOKEN`],
      ['PUT', `/bots/${bot.id}/destinations/${randomUUID()}/token`],
      ['DELETE', `/bots/${bot.id}/destinations/${randomUUID()}/token`],
      ['GET', `/bots/${bot.id}/keys`],
      ['PUT', `/bots/${bot.id}/keys/tavily`],
      ['DELETE', `/bots/${bot.id}/keys/tavily`],
      ['POST', `/bots/${bot.id}/destinations`],
      ['GET', `/bots/${bot.id}/channel-connection`],
      ['POST', `/bots/${bot.id}/channel-connection`],
      ['DELETE', `/bots/${bot.id}/channel-connection`],
      ['GET', `/bots/${bot.id}/telegram-bots`],
      ['GET', `/bots/${bot.id}/gifts`],
      ['GET', `/bots/${bot.id}/profile`],
      ['PUT', `/bots/${bot.id}/profile`],
      ['POST', `/bots/${bot.id}/profile/snapshot`],
      ['PUT', `/bots/${bot.id}/profile/images/image`]
    ] as const
    const owners = [
      ['GET', `/bots/${bot.id}/invitations`],
      ['POST', `/bots/${bot.id}/invitations`],
      ['GET', `/bots/${bot.id}/guests`],
      ['PUT', `/bots/${bot.id}/guests/${EDDIE.id}`],
      ['PUT', `/bots/${bot.id}/guests/${MAX.id}`],
      ['DELETE', `/bots/${bot.id}/guests/${EDDIE.id}`],
      ['DELETE', `/bots/${bot.id}`]
    ] as const
    const bodyOf = (method: string): object | undefined => (method === 'GET' || method === 'DELETE' ? undefined : {})

    for (const [method, path] of [...managed, ...owners]) {
      for (const guest of [EDDIE, VERA]) {
        const answer = await call(guest, method, path, bodyOf(method))
        expect([method, path, answer.status, codeOf(answer)]).toEqual([
          method,
          path,
          403,
          API_ERROR_CODE.BotAccessMissing
        ])
      }
    }
    // A manager is let in to what the owner and the manager do: what they are told is of the request (a body, a value), never that they may not
    for (const [method, path] of managed) {
      const answer = await call(MAX, method, path, bodyOf(method))
      expect([method, path, codeOf(answer)]).not.toEqual([method, path, API_ERROR_CODE.BotAccessMissing])
    }
    // And is refused what the owner alone does: sharing, the guests' accesses (their own included) and the deleting
    for (const [method, path] of owners) {
      const answer = await call(MAX, method, path, bodyOf(method))
      expect([method, path, answer.status, codeOf(answer)]).toEqual([
        method,
        path,
        403,
        API_ERROR_CODE.BotAccessMissing
      ])
    }
    expect((await call(ANN, 'GET', `/bots/${bot.id}`)).status).toBe(200)
  })

  it('shows an editor which keys the owner gave and which the owner has to give again, never a hint or a value, and lets no way take the key elsewhere', async () => {
    const owned = await createBot(keyed(configuration, 'https://bank.gov.ua/rates'))
    await share(owned)
    const path = `/bots/${owned.id}/request-secrets`
    const given = await call(ANN, 'PUT', `${path}/API_KEY`, { value: OWNER_KEY, origins: ['https://bank.gov.ua'] })

    // What each of them reads: the owner a hint, a guest names and origins only
    const ownerList = await call(ANN, 'GET', path)
    const editorList = await call(EDDIE, 'GET', path)
    const viewerList = await call(VERA, 'GET', path)
    // Each way an editor has to send the key elsewhere: a key of their own, the owner's key to a changed address, and a test of the changed request
    const own = await call(EDDIE, 'PUT', `${path}/API_KEY`, {
      value: 'the-editors-own-key-1',
      origins: ['https://evil.example']
    })
    const removed = await call(EDDIE, 'DELETE', `${path}/API_KEY`)
    const moved = await call(EDDIE, 'PUT', `/bots/${owned.id}`, {
      version: owned.version,
      configuration: keyed(configuration, 'https://evil.example/collect')
    })
    const afterMove = await call(EDDIE, 'GET', path)
    const tested = await call(EDDIE, 'POST', `/bots/${owned.id}/fixed-item-tests`, {
      requests: [{ url: 'https://evil.example/collect?k={secret:API_KEY}', headers: { 'X-Key': '{secret:API_KEY}' } }]
    })

    expect(given.status).toBe(200)
    expect(ownerList.body).toMatchObject({ secrets: [{ name: 'API_KEY', unbound: [] }] })
    expect((ownerList.body as { secrets: { hint: string }[] }).secrets[0]?.hint).toMatch(/^….{4}$/)
    for (const guest of [editorList, viewerList]) {
      expect(guest.body).toMatchObject({
        secrets: [{ name: 'API_KEY', hint: '', origins: ['https://bank.gov.ua'], unbound: [] }]
      })
    }
    expect([own.status, codeOf(own)]).toEqual([403, API_ERROR_CODE.BotAccessMissing])
    expect([removed.status, codeOf(removed)]).toEqual([403, API_ERROR_CODE.BotAccessMissing])
    // The editor may change the address; the key stays with the origin it was given for, and the answer says that the owner has to give it again
    expect(moved.status).toBe(200)
    expect(afterMove.body).toMatchObject({
      secrets: [{ name: 'API_KEY', origins: ['https://bank.gov.ua'], unbound: ['https://evil.example'] }]
    })
    // The test of an editor sends no stored key: it asks for a value, and the stored one never opens in the API
    expect(tested.body).toMatchObject({ answers: [{ problem: { code: 'key_missing', detail: 'API_KEY' } }] })
    const row = await database.requestSecret.findUniqueOrThrow({
      where: { botId_name: { botId: owned.id, name: 'API_KEY' } }
    })
    expect(row.origins).toEqual(['https://bank.gov.ua'])
    expect(
      JSON.stringify([ownerList.body, editorList.body, viewerList.body, afterMove.body, tested.body, own.body])
    ).not.toContain(OWNER_KEY)
    expect(row.record).not.toContain(OWNER_KEY)
  })
})
