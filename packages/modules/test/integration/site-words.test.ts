import { HttpException, NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import { API_ERROR_CODE, AUDIT_ACTION, AUDIT_TARGET, PERMISSION, SITE_TEXT_SCOPE } from '@quaerentor/contracts'
import { auditedOf, requiredOf } from '../../src/access/index.js'
import type { FileStorage } from '../../src/accounts/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import {
  PhotoRefused,
  SITE_CONTENT,
  SiteContent,
  SiteContentHidden,
  TextOutsideGroup
} from '../../src/site/application/site-content.js'
import { PrismaSiteDocuments } from '../../src/site/infrastructure/prisma-site-documents.js'
import { AdminSiteContentController } from '../../src/site/interfaces/admin-site-content.controller.js'
import { rethrowSiteError } from '../../src/site/interfaces/site-error.js'
import { SiteWordsController } from '../../src/site/interfaces/site-words.controller.js'
import { SiteModule } from '../../src/site/site.module.js'
import { FileStorageUnavailable } from '../../src/accounts/application/file-storage.js'
import { createTestDatabase } from './support/test-database.js'

const ADMIN = '00000000-0000-4000-8000-0000000000a1'
const AT = new Date('2026-12-23T10:00:00Z')
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]).toString('base64')
const call = (params: Record<string, string>, body: unknown): never =>
  ({ params, body, answer: null, note: {} }) as never

describe('the store and the routes of the words of the website (task 14.10)', () => {
  let database: Database
  let drop: () => Promise<void>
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
  const logger = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
  const gate = { accessFor: () => Promise.resolve({ entries: [] }) }
  const content = (): SiteContent =>
    new SiteContent(new PrismaSiteDocuments(database), files, gate, { now: () => AT }, logger)

  beforeAll(async () => {
    const test = await createTestDatabase('site_words')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  beforeEach(async () => {
    await database.siteDocument.deleteMany()
    await database.user.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('keeps a document in one row, the last change over the one before, and none for no one', async () => {
    const documents = new PrismaSiteDocuments(database)
    expect(await documents.all()).toEqual([])
    await documents.save({ key: 'questions', document: { entries: null }, changedAt: AT, changedBy: ADMIN })
    await documents.save({ key: 'questions', document: { entries: [] }, changedAt: AT, changedBy: null })

    expect(await documents.all()).toEqual([
      { key: 'questions', document: { entries: [] }, changedAt: AT, changedBy: null }
    ])
    expect(await database.siteDocument.count()).toBe(1)
  })

  it('saves a document only over the revision that it read, so that two saves at once keep one of them and tell the other (I-166)', async () => {
    const documents = new PrismaSiteDocuments(database)
    const record = (revision: number): Parameters<PrismaSiteDocuments['saveIfRevision']>[0] => ({
      key: 'intro-videos',
      document: { revision, videos: [] },
      changedAt: AT,
      changedBy: ADMIN
    })

    // Two admins who read no document: one creates it, the other is told it was created
    const firsts = await Promise.all([
      documents.saveIfRevision(record(0), null),
      documents.saveIfRevision(record(0), null)
    ])
    expect(firsts.filter(Boolean)).toHaveLength(1)
    // Two who read revision 0: one saves revision 1, the other is told
    const seconds = await Promise.all([documents.saveIfRevision(record(1), 0), documents.saveIfRevision(record(1), 0)])
    expect(seconds.filter(Boolean)).toHaveLength(1)
    expect(await documents.saveIfRevision(record(2), 0)).toBe(false)
    expect(await documents.saveIfRevision(record(2), 1)).toBe(true)
    expect((await documents.all())[0]?.document).toEqual({ revision: 2, videos: [] })
  })

  it('keeps a second document in the same transaction as the first, and none of it when the first is refused (I-235)', async () => {
    const documents = new PrismaSiteDocuments(database)
    const list = (revision: number): Parameters<PrismaSiteDocuments['saveIfRevision']>[0] => ({
      key: 'intro-videos',
      document: { revision, videos: [] },
      changedAt: AT,
      changedBy: ADMIN
    })
    const places = (language: string): Parameters<PrismaSiteDocuments['saveIfRevision']>[0] => ({
      key: 'intro-video-places',
      document: { places: [{ language }] },
      changedAt: AT,
      changedBy: ADMIN
    })

    expect(await documents.saveIfRevision(list(0), null, places('uk'))).toBe(true)
    // Two who read revision 0: the one that is told keeps nothing of its places, and the other's stay
    const seconds = await Promise.all([
      documents.saveIfRevision(list(1), 0, places('en')),
      documents.saveIfRevision(list(1), 0, places('fr'))
    ])
    expect(seconds.filter(Boolean)).toHaveLength(1)
    expect(await documents.saveIfRevision(list(5), 0, places('de'))).toBe(false)

    const kept = await documents.all()
    expect(kept.find(({ key }) => key === 'intro-videos')?.document).toEqual({ revision: 1, videos: [] })
    const winner = seconds[0] ? 'en' : 'fr'
    expect(kept.find(({ key }) => key === 'intro-video-places')?.document).toEqual({ places: [{ language: winner }] })
  })

  it('tells a failure of the store that is no clash of two saves, and does not take it for one (I-166)', async () => {
    const store = { siteDocument: { create: () => Promise.reject(new Error('the store is down')) } }
    const broken = new PrismaSiteDocuments({
      ...store,
      $transaction: (run: (transaction: typeof store) => Promise<boolean>) => run(store)
    } as unknown as Database)

    await expect(
      broken.saveIfRevision({ key: 'intro-videos', document: {}, changedAt: AT, changedBy: ADMIN }, null)
    ).rejects.toThrow('the store is down')
  })

  it('keeps the samples that are hidden for the landing page, and none for the other group or a document that no longer parses (task 25.8)', async () => {
    const site = content()
    expect((await site.wordsOf(SITE_TEXT_SCOPE.Landing, undefined)).samplesHidden).toEqual([])

    await site.saveSamples({ hidden: ['prices', 'news'] }, ADMIN)

    expect((await site.wordsOf(SITE_TEXT_SCOPE.Landing, undefined)).samplesHidden).toEqual(['prices', 'news'])
    expect((await site.content()).landing.samplesHidden).toEqual(['prices', 'news'])
    expect((await site.content()).changes.samples).toMatchObject({ changedAt: AT.toISOString() })

    await database.siteDocument.update({ where: { key: 'samples' }, data: { document: { hidden: ['sports'] } } })

    expect((await site.wordsOf(SITE_TEXT_SCOPE.Landing, undefined)).samplesHidden).toEqual([])
  })

  it('names the emails of the admins who still have an account, and none for no one', async () => {
    const documents = new PrismaSiteDocuments(database)
    await database.user.create({
      data: { id: ADMIN, email: 'admin@example.com', language: 'en', timeZone: 'UTC', createdAt: AT }
    })

    expect(await documents.emailsOf([])).toEqual(new Map())
    expect(await documents.emailsOf([ADMIN, '00000000-0000-4000-8000-0000000000a2'])).toEqual(
      new Map([[ADMIN, 'admin@example.com']])
    )
  })

  it('is made over the store and the files by the provider of the module', () => {
    const providers = Reflect.getMetadata('providers', SiteModule) as {
      provide: unknown
      useFactory?: (...services: unknown[]) => unknown
    }[]
    const provider = providers.find((each) => each.provide === SITE_CONTENT)

    expect(provider?.useFactory?.(database, files, gate, { now: () => AT }, logger)).toBeInstanceOf(SiteContent)
  })

  it('names the permission and the audit action of each route of the admin area, and what each is done to', () => {
    const controller = AdminSiteContentController
    const route = (name: string): object => Reflect.get(controller.prototype, name) as object
    for (const name of ['read', 'saveTexts', 'saveQuestions', 'saveTestimonials', 'saveSamples', 'uploadPhoto']) {
      expect(requiredOf(controller, route(name))).toEqual([PERMISSION.ContentManage])
    }
    expect(auditedOf(route('read'))).toBeUndefined()

    const texts = auditedOf(route('saveTexts'))
    expect(texts?.action).toBe(AUDIT_ACTION.SiteTexts)
    expect(texts?.of(call({ scope: 'landing' }, { texts: { 'Landing.a.b': { en: 'Words' } } }))).toEqual({
      type: AUDIT_TARGET.Content,
      id: 'texts:landing',
      change: { keys: ['Landing.a.b'] }
    })
    expect(texts?.of(call({}, { texts: {} }))).toMatchObject({ id: 'texts:' })
    expect(auditedOf(route('saveQuestions'))?.action).toBe(AUDIT_ACTION.SiteQuestions)
    expect(auditedOf(route('saveQuestions'))?.of(call({}, { entries: [{}, {}] }))).toEqual({
      type: AUDIT_TARGET.Content,
      id: 'questions',
      change: { entries: 2 }
    })
    expect(auditedOf(route('saveTestimonials'))?.of(call({}, { entries: null }))).toMatchObject({
      id: 'testimonials',
      change: { entries: null }
    })
    expect(auditedOf(route('saveSamples'))?.action).toBe(AUDIT_ACTION.SiteSamples)
    expect(auditedOf(route('saveSamples'))?.of(call({}, { hidden: ['news'] }))).toEqual({
      type: AUDIT_TARGET.Content,
      id: 'samples',
      change: { hidden: ['news'] }
    })
    expect(auditedOf(route('uploadPhoto'))?.action).toBe(AUDIT_ACTION.SitePhoto)
    expect(auditedOf(route('uploadPhoto'))?.of(call({}, {}))).toMatchObject({ id: 'photo' })
  })

  it('answers the admin routes, a group that is not one with 404 and a key out of its group with 422', async () => {
    const admin = new AdminSiteContentController(content())
    const user = { id: ADMIN } as never

    expect((await admin.read()).changes.landing).toBeNull()
    const saved = await admin.saveTexts('landing', { texts: { 'Landing.how.title': { en: 'A' } } }, user)
    expect(saved.changedAt).toBe(AT.toISOString())
    expect((await admin.read()).landing.texts).toEqual({ 'Landing.how.title': { en: 'A' } })
    expect(() => admin.saveTexts('other', { texts: {} }, user)).toThrow(NotFoundException)
    await expect(admin.saveTexts('landing', { texts: { 'Cabinet.x': { en: 'A' } } }, user)).rejects.toThrow(
      UnprocessableEntityException
    )
    await admin.saveQuestions({ entries: [] }, user)
    await admin.saveTestimonials({ entries: null }, user)
    const { key } = await admin.uploadPhoto({ image: JPEG })
    expect(kept.has(key)).toBe(true)
    await expect(admin.uploadPhoto({ image: 'AAAA' })).rejects.toMatchObject({
      response: { code: API_ERROR_CODE.ImageRefused }
    })
  })

  it('answers the words to everyone, the social project’s only to those who may open it, and a photo with its headers', async () => {
    const words = new SiteWordsController(content())

    expect(await words.read('landing', { headers: {} })).toEqual({
      texts: {},
      questions: null,
      testimonials: null,
      samplesHidden: [],
      introVideos: [],
      introPlaces: []
    })
    expect(() => words.read('other', { headers: {} })).toThrow(NotFoundException)
    await expect(words.read(SITE_TEXT_SCOPE.SocialProject, { headers: {} })).rejects.toThrow(NotFoundException)

    const { key } = await content().uploadPhoto(JPEG)
    const headers: Record<string, string> = {}
    const response = { setHeader: (name: string, value: string): void => void (headers[name] = value) }
    const file = await words.photo(key.slice('site/'.length), response)
    expect(file.getHeaders().type).toBe('image/jpeg')
    expect(headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expect(headers['x-content-type-options']).toBe('nosniff')
    await expect(words.photo('nothing.jpg', response)).rejects.toThrow(NotFoundException)
  })

  it('throws each failure of the words as the answer of the contract, and what it does not know as it is', () => {
    expect(() => rethrowSiteError(new SiteContentHidden())).toThrow(NotFoundException)
    expect(() => rethrowSiteError(new TextOutsideGroup('x'))).toThrow(UnprocessableEntityException)
    expect(() => rethrowSiteError(new PhotoRefused())).toThrow(HttpException)
    expect(() => rethrowSiteError(new FileStorageUnavailable('down'))).toThrow(HttpException)
    expect(() => rethrowSiteError(new Error('other'))).toThrow('other')
  })
})
