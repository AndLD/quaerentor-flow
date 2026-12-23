import { NotFoundException } from '@nestjs/common'
import { AUDIT_ACTION, AUDIT_TARGET, CONTENT_KEY, PERMISSION } from '@quaerentor/contracts'
import { auditedOf, requiredOf } from '../../src/access/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { ContentVisibility, CONTENT_VISIBILITY } from '../../src/site/application/content-visibility.js'
import { PrismaContentVisibilityRepository } from '../../src/site/infrastructure/prisma-content-visibility-repository.js'
import { AdminContentController } from '../../src/site/interfaces/admin-content.controller.js'
import { ContentController } from '../../src/site/interfaces/content.controller.js'
import { SiteModule } from '../../src/site/site.module.js'
import { createTestDatabase } from './support/test-database.js'

const KEY = CONTENT_KEY.SocialProject
const ADMIN = '00000000-0000-4000-8000-0000000000a1'
const AT = new Date('2026-12-23T10:00:00Z')

describe('the store and the routes of the public content (task 14.14)', () => {
  let database: Database
  let drop: () => Promise<void>

  beforeAll(async () => {
    const test = await createTestDatabase('content_visibility')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  beforeEach(async () => {
    await database.contentVisibility.deleteMany()
    await database.user.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('keeps nothing of an entry no admin switched, and what was switched last, in one row', async () => {
    const repository = new PrismaContentVisibilityRepository(database)
    expect(await repository.all()).toEqual([])

    await repository.save({ key: KEY, visible: true, changedAt: AT, changedBy: ADMIN })
    await repository.save({ key: KEY, visible: false, changedAt: new Date(AT.getTime() + 1000), changedBy: null })

    expect(await repository.all()).toEqual([
      { key: KEY, visible: false, changedAt: new Date(AT.getTime() + 1000), changedBy: null }
    ])
    expect(await database.contentVisibility.count()).toBe(1)
  })

  it('does not take a row whose key left the catalog for an entry', async () => {
    await database.contentVisibility.create({ data: { key: 'gone-page', visible: true, updatedAt: AT } })

    expect(await new PrismaContentVisibilityRepository(database).all()).toEqual([])
  })

  it('names the emails of the admins who still have an account, and none for no one', async () => {
    const repository = new PrismaContentVisibilityRepository(database)
    await database.user.create({
      data: { id: ADMIN, email: 'admin@example.com', language: 'en', timeZone: 'UTC', createdAt: AT }
    })

    expect(await repository.emailsOf([])).toEqual(new Map())
    expect(await repository.emailsOf([ADMIN, '00000000-0000-4000-8000-0000000000a2'])).toEqual(
      new Map([[ADMIN, 'admin@example.com']])
    )
  })

  it('is made over the store by the provider of the module', () => {
    const providers = Reflect.getMetadata('providers', SiteModule) as {
      provide: unknown
      useFactory?: (...services: unknown[]) => unknown
    }[]
    const provider = providers.find((each) => each.provide === CONTENT_VISIBILITY)

    expect(provider?.useFactory?.(database, {}, {}, {}, {})).toBeInstanceOf(ContentVisibility)
  })

  it('names the permissions and the audit action of each route of the admin area', () => {
    const controller = AdminContentController
    const list = Reflect.get(controller.prototype, 'list') as object
    const set = Reflect.get(controller.prototype, 'set') as object

    expect(requiredOf(controller, list)).toEqual([PERMISSION.ContentVisibility, PERMISSION.ContentPreview])
    expect(requiredOf(controller, set)).toEqual([PERMISSION.ContentVisibility])
    const audited = auditedOf(set)
    expect(audited?.action).toBe(AUDIT_ACTION.ContentVisibility)
    expect(audited?.of({ params: { key: KEY }, body: { visible: true }, answer: null, note: {} })).toEqual({
      type: AUDIT_TARGET.Content,
      id: KEY,
      change: { visible: true }
    })
    expect(audited?.of({ params: {}, body: { visible: false }, answer: null, note: {} })).toMatchObject({ id: null })
  })

  it('answers the list by the permissions held, and a switch for a key of the catalog only', async () => {
    const content = new ContentVisibility(
      new PrismaContentVisibilityRepository(database),
      { userOf: () => Promise.resolve(null), hasSecondFactor: () => Promise.resolve(false) },
      { permissionsOf: () => Promise.resolve([]) },
      { now: () => AT },
      { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
    )
    const admin = new AdminContentController(content)
    await database.user.create({
      data: { id: ADMIN, email: 'admin@example.com', language: 'en', timeZone: 'UTC', createdAt: AT }
    })

    const switched = await admin.set(KEY, { visible: true }, { id: ADMIN } as never)
    expect(switched).toMatchObject({ key: KEY, visible: true, changedBy: { id: ADMIN, email: 'admin@example.com' } })
    expect((await admin.list([PERMISSION.ContentVisibility])).entries[0]?.changedBy?.email).toBe('admin@example.com')
    expect((await admin.list([PERMISSION.ContentPreview])).entries[0]?.changedBy).toBeNull()
    expect(() => admin.set('unknown', { visible: true }, { id: ADMIN } as never)).toThrow(NotFoundException)

    const open = new ContentController(content)
    expect(await open.read({ headers: {} })).toEqual({ entries: [{ key: KEY, access: 'visible' }] })
  })
})
