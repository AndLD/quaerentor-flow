import type { INestApplication } from '@nestjs/common'
import {
  AUDIT_ACTION,
  CONTENT_KEY,
  PERMISSION,
  roleSchema,
  siteChangeSchema,
  siteContentSchema,
  sitePhotoSchema,
  siteWordsSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { FileStorage } from '@quaerentor/modules/accounts'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

/** A JPEG as far as the API looks: its first bytes, and a few more. */
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')

describe("the API's words of the website that admins edit (task 14.10)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const kept = new Map<string, Uint8Array>()
  const files: FileStorage = {
    keeps: true,
    put: (key, bytes) => Promise.resolve(void kept.set(key, bytes)),
    putStream: () => Promise.reject(new Error('not used')),
    get: (key) => Promise.resolve(kept.get(key) ?? null),
    read: () => Promise.resolve(null),
    size: () => Promise.resolve(null),
    delete: (key) => Promise.resolve(void kept.delete(key))
  }
  let OWNER: SignedInUser
  let EDITOR: SignedInUser
  let SWITCHER: SignedInUser
  let ANN: SignedInUser

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown; headers: Headers }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    const text = await response.text()
    return {
      status: response.status,
      body: text === '' ? null : (JSON.parse(text) as unknown),
      headers: response.headers
    }
  }

  const roleFor = async (name: string, permissions: string[]): Promise<string> =>
    roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body).id

  const words = async (user: SignedInUser | null, scope: string): ReturnType<typeof call> =>
    call(user, 'GET', `/site/texts/${scope}`)

  beforeAll(async () => {
    const test = await createTestDatabase('api_site_content')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue, files }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    EDITOR = await signedInWithSecondFactor(url, cognito, 'editor@example.com')
    expect(
      (
        await call(
          OWNER,
          'PUT',
          `/admin/admins/${EDITOR.id}/roles/${await roleFor('editors', [PERMISSION.ContentManage])}`
        )
      ).status
    ).toBe(200)
    SWITCHER = await signedInWithSecondFactor(url, cognito, 'switcher@example.com')
    const switchers = await roleFor('switchers', [PERMISSION.ContentVisibility])
    expect((await call(OWNER, 'PUT', `/admin/admins/${SWITCHER.id}/roles/${switchers}`)).status).toBe(200)
    ANN = await signedIn(url, cognito, 'ann@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('shows what the web app ships with until an admin sets something', async () => {
    const landing = await words(null, 'landing')
    expect(landing.status).toBe(200)
    expect(landing.headers.get('cache-control')).toBe('no-store')
    expect(siteWordsSchema.parse(landing.body)).toEqual({
      texts: {},
      questions: null,
      testimonials: null,
      samplesHidden: [],
      introVideos: [],
      introPlaces: []
    })
    const content = siteContentSchema.parse((await call(EDITOR, 'GET', '/admin/site-content')).body)
    expect(content.changes).toEqual({
      landing: null,
      socialProject: null,
      questions: null,
      testimonials: null,
      samples: null
    })
  })

  it('lets content.manage read and save, and nothing else', async () => {
    for (const other of [SWITCHER, ANN, null]) {
      expect((await call(other, 'GET', '/admin/site-content')).status).toBe(other === null ? 401 : 403)
      const saved = await call(other, 'PUT', '/admin/site-content/texts/landing', { texts: {} })
      expect(saved.status).toBe(other === null ? 401 : 403)
    }
    expect((await call(SWITCHER, 'PUT', '/admin/site-content/questions', { entries: null })).status).toBe(403)
    expect((await call(ANN, 'POST', '/admin/site-content/photos', { image: JPEG })).status).toBe(403)
  })

  it('shows a saved text at once, in the language it was set in, and brings the shipped one back', async () => {
    const texts = {
      'Landing.how.title': { uk: 'Як це працює', en: 'How it really works' },
      'Site.lead': { en: 'A new lead' }
    }
    const saved = await call(EDITOR, 'PUT', '/admin/site-content/texts/landing', { texts })
    expect(saved.status).toBe(200)
    expect(siteChangeSchema.parse(saved.body).changedBy).toEqual({ id: EDITOR.id, email: 'editor@example.com' })
    expect(siteWordsSchema.parse((await words(null, 'landing')).body).texts).toEqual(texts)
    expect(siteWordsSchema.parse((await words(ANN, 'landing')).body).texts).toEqual(texts)

    expect((await call(EDITOR, 'PUT', '/admin/site-content/texts/landing', { texts: {} })).status).toBe(200)
    expect(siteWordsSchema.parse((await words(null, 'landing')).body).texts).toEqual({})
  })

  it('keeps a placeholder of a text and refuses braces that are not one, tags and an empty or a long text', async () => {
    const put = (texts: unknown): ReturnType<typeof call> =>
      call(EDITOR, 'PUT', '/admin/site-content/texts/landing', { texts })
    expect((await put({ 'Landing.examples.madeAt': { en: 'Made on {date}' } })).status).toBe(200)
    for (const refused of ['Made {on', 'a } b', '<b>bold</b>', 'x {a b}', '', '   ', 'line\nbreak', 'x'.repeat(2001)]) {
      expect((await put({ 'Landing.how.title': { en: refused } })).status).toBe(400)
    }
    expect((await put({ 'Landing.how.title': {} })).status).toBe(400)
    expect((await put({ 'Landing.how.title': { xx: 'Nein' } })).status).toBe(400)
    expect((await put({ 'not a key': { en: 'x' } })).status).toBe(400)
    expect((await put({})).status).toBe(200)
  })

  it('refuses a key that is not of the group, and a group that does not exist', async () => {
    const own = { 'Landing.how.title': { en: 'Fine' } }
    expect((await call(EDITOR, 'PUT', '/admin/site-content/texts/social-project', { texts: own })).status).toBe(422)
    expect(
      (await call(EDITOR, 'PUT', '/admin/site-content/texts/landing', { texts: { 'Cabinet.title': { en: 'x' } } }))
        .status
    ).toBe(422)
    // The landing page's card of the social project is as hidden as its page: no group of texts has it
    const card = { 'Landing.more.social.title': { en: 'x' } }
    expect((await call(EDITOR, 'PUT', '/admin/site-content/texts/landing', { texts: card })).status).toBe(422)
    expect((await call(EDITOR, 'PUT', '/admin/site-content/texts/social-project', { texts: card })).status).toBe(422)
    expect((await call(EDITOR, 'PUT', '/admin/site-content/texts/other', { texts: {} })).status).toBe(404)
    expect((await words(null, 'other')).status).toBe(404)
    expect(siteWordsSchema.parse((await words(null, 'landing')).body).texts).toEqual({})
  })

  it("tells the social project's texts only to those who may open that page", async () => {
    const texts = { 'SocialProject.lead': { uk: 'Новий вступ', en: 'A new lead' } }
    expect((await call(EDITOR, 'PUT', '/admin/site-content/texts/social-project', { texts })).status).toBe(200)
    // Hidden by default: not to a visitor, a user, or an admin who may not preview, and not even to the admin who edits it
    for (const other of [null, ANN, EDITOR, SWITCHER]) expect((await words(other, 'social-project')).status).toBe(404)
    expect((await words(OWNER, 'social-project')).status).toBe(200)

    expect((await call(SWITCHER, 'PUT', `/admin/content/${CONTENT_KEY.SocialProject}`, { visible: true })).status).toBe(
      200
    )
    const open = await words(null, 'social-project')
    expect(siteWordsSchema.parse(open.body)).toEqual({
      texts,
      questions: null,
      testimonials: null,
      samplesHidden: [],
      introVideos: [],
      introPlaces: []
    })
    expect(open.headers.get('vary')).toBe('Cookie')
    expect(siteWordsSchema.parse((await words(null, 'landing')).body).texts).toEqual({})

    expect(
      (await call(SWITCHER, 'PUT', `/admin/content/${CONTENT_KEY.SocialProject}`, { visible: false })).status
    ).toBe(200)
    expect((await words(null, 'social-project')).status).toBe(404)
  })

  it('hides the samples of the landing page that an admin chose, each once, and shows them all again with an empty list (task 25.8)', async () => {
    const hidden = async (scope: string): Promise<unknown> =>
      siteWordsSchema.parse((await words(null, scope)).body).samplesHidden
    expect(await hidden('landing')).toEqual([])
    expect((await call(SWITCHER, 'PUT', '/admin/site-content/samples', { hidden: ['news'] })).status).toBe(403)

    expect((await call(EDITOR, 'PUT', '/admin/site-content/samples', { hidden: ['tickets', 'news'] })).status).toBe(200)
    expect(await hidden('landing')).toEqual(['tickets', 'news'])
    const content = await call(EDITOR, 'GET', '/admin/site-content')
    expect(siteContentSchema.parse(content.body)).toMatchObject({
      landing: { samplesHidden: ['tickets', 'news'] },
      changes: { samples: { changedBy: { id: EDITOR.id } } }
    })

    for (const body of [
      { hidden: ['news', 'news'] },
      { hidden: ['sports'] },
      { hidden: 'news' },
      {},
      { hidden: [], more: 1 }
    ]) {
      expect((await call(EDITOR, 'PUT', '/admin/site-content/samples', body)).status).toBe(400)
    }
    expect(await hidden('landing')).toEqual(['tickets', 'news'])
    expect(
      (await call(EDITOR, 'PUT', '/admin/site-content/samples', { hidden: ['news', 'prices', 'tickets'] })).status
    ).toBe(200)
    expect(await hidden('landing')).toEqual(['news', 'prices', 'tickets'])
    expect((await call(EDITOR, 'PUT', '/admin/site-content/samples', { hidden: [] })).status).toBe(200)
    expect(await hidden('landing')).toEqual([])

    await database.siteDocument.upsert({
      where: { key: 'samples' },
      create: { key: 'samples', document: { hidden: 'all' }, updatedAt: new Date() },
      update: { document: { hidden: 'all' } }
    })
    expect(await hidden('landing')).toEqual([])
    await database.siteDocument.deleteMany()
  })

  it('keeps the questions and answers, in order, and brings the shipped ones back with null', async () => {
    const entries = [
      { question: { uk: 'Що це?', en: 'What is it?' }, answer: { uk: 'Сервіс.', en: 'A service.' } },
      { question: { uk: 'Скільки?', en: 'How much?' }, answer: { uk: 'Безкоштовно.', en: 'Free.' } }
    ]
    expect((await call(EDITOR, 'PUT', '/admin/site-content/questions', { entries })).status).toBe(200)
    expect(siteWordsSchema.parse((await words(null, 'landing')).body).questions).toEqual(entries)
    expect(
      (await call(EDITOR, 'PUT', '/admin/site-content/questions', { entries: [{ question: { uk: 'x' } }] })).status
    ).toBe(400)
    expect(
      (
        await call(EDITOR, 'PUT', '/admin/site-content/questions', {
          entries: Array.from({ length: 31 }, () => entries[0])
        })
      ).status
    ).toBe(400)
    // An empty list is a list: the section has no question
    expect((await call(EDITOR, 'PUT', '/admin/site-content/questions', { entries: [] })).status).toBe(200)
    expect(siteWordsSchema.parse((await words(null, 'landing')).body).questions).toEqual([])
    expect((await call(EDITOR, 'PUT', '/admin/site-content/questions', { entries: null })).status).toBe(200)
    expect(siteWordsSchema.parse((await words(null, 'landing')).body).questions).toBeNull()
  })

  it("keeps a testimonial's photo in the file storage, serves it, and deletes it when no testimonial keeps it", async () => {
    expect(
      (
        await call(EDITOR, 'POST', '/admin/site-content/photos', {
          image: Buffer.from('not a picture').toString('base64')
        })
      ).status
    ).toBe(422)
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64')
    expect((await call(EDITOR, 'POST', '/admin/site-content/photos', { image: png })).status).toBe(422)
    expect(kept.size).toBe(0)

    const { key } = sitePhotoSchema.parse(
      (await call(EDITOR, 'POST', '/admin/site-content/photos', { image: JPEG })).body
    )
    expect(key).toMatch(/^site\//)
    const name = key.slice('site/'.length)
    const served = await fetch(`${url}/api/files/site/${name}`)
    expect(served.status).toBe(200)
    expect(served.headers.get('content-type')).toBe('image/jpeg')
    expect(served.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(served.headers.get('x-content-type-options')).toBe('nosniff')
    expect((await fetch(`${url}/api/files/site/nothing.jpg`)).status).toBe(404)
    expect((await fetch(`${url}/api/files/site/..%2Favatars%2Fx.jpg`)).status).toBe(404)

    const one = { name: { uk: 'Ганна', en: 'Hanna' }, text: { uk: 'Добре', en: 'Good' }, photo: key }
    const other = { name: { uk: 'Іван', en: 'Ivan' }, text: { uk: 'Чудово', en: 'Great' }, photo: null }
    expect((await call(EDITOR, 'PUT', '/admin/site-content/testimonials', { entries: [one, other] })).status).toBe(200)
    expect(siteWordsSchema.parse((await words(null, 'landing')).body).testimonials).toEqual([one, other])
    expect(kept.has(key)).toBe(true)

    // A key that is no photo's is refused, whichever folder it names
    const forged = { ...one, photo: 'avatars/00000000-0000-4000-8000-000000000000.jpg' }
    expect((await call(EDITOR, 'PUT', '/admin/site-content/testimonials', { entries: [forged] })).status).toBe(400)

    expect(
      (await call(EDITOR, 'PUT', '/admin/site-content/testimonials', { entries: [{ ...one, photo: null }] })).status
    ).toBe(200)
    expect(kept.has(key)).toBe(false)
    expect((await fetch(`${url}/api/files/site/${name}`)).status).toBe(404)
    expect((await call(EDITOR, 'PUT', '/admin/site-content/testimonials', { entries: null })).status).toBe(200)
    expect(siteWordsSchema.parse((await words(null, 'landing')).body).testimonials).toBeNull()
  })

  it('shows the shipped words when a stored document no longer parses', async () => {
    await database.siteDocument.upsert({
      where: { key: 'questions' },
      create: { key: 'questions', document: { entries: 'not a list' }, updatedAt: new Date() },
      update: { document: { entries: 'not a list' } }
    })
    expect(siteWordsSchema.parse((await words(null, 'landing')).body).questions).toBeNull()
    await database.siteDocument.deleteMany()
  })

  it('keeps every change in the audit log by its keys, never by its words, and a refused one out of it', async () => {
    const count = (action: string): Promise<number> => database.auditEntry.count({ where: { action } })
    const before = await count(AUDIT_ACTION.SiteTexts)
    expect((await call(SWITCHER, 'PUT', '/admin/site-content/texts/landing', { texts: {} })).status).toBe(403)
    expect(await count(AUDIT_ACTION.SiteTexts)).toBe(before)

    await call(EDITOR, 'PUT', '/admin/site-content/texts/landing', {
      texts: { 'Landing.how.title': { en: 'Secret words' } }
    })
    const [entry] = await database.auditEntry.findMany({
      where: { action: AUDIT_ACTION.SiteTexts },
      orderBy: { at: 'desc' },
      take: 1
    })
    expect(entry).toMatchObject({
      actorId: EDITOR.id,
      targetType: 'content',
      targetId: 'texts:landing',
      change: { keys: ['Landing.how.title'] }
    })
    expect(JSON.stringify(entry?.change)).not.toContain('Secret words')
    const questions = await count(AUDIT_ACTION.SiteQuestions)
    await call(EDITOR, 'PUT', '/admin/site-content/questions', { entries: null })
    expect(await count(AUDIT_ACTION.SiteQuestions)).toBe(questions + 1)
    const samples = await count(AUDIT_ACTION.SiteSamples)
    await call(EDITOR, 'PUT', '/admin/site-content/samples', { hidden: ['news'] })
    expect(await count(AUDIT_ACTION.SiteSamples)).toBe(samples + 1)
    const photos = await count(AUDIT_ACTION.SitePhoto)
    await call(EDITOR, 'POST', '/admin/site-content/photos', { image: JPEG })
    expect(await count(AUDIT_ACTION.SitePhoto)).toBe(photos + 1)
  })
})
