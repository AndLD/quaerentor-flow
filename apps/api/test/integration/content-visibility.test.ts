import type { INestApplication } from '@nestjs/common'
import {
  AUDIT_ACTION,
  CONTENT_KEYS,
  CONTENT_KEY,
  contentAccessSchema,
  contentStateListSchema,
  contentStateSchema,
  ownAccessSchema,
  PERMISSION,
  roleSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const SOCIAL = CONTENT_KEY.SocialProject
const LIBRARY = CONTENT_KEY.BotsLibrary
/** What an admin who may preview sees of the bots library, which no one switched. */
const LIBRARY_PREVIEW = { key: LIBRARY, access: 'preview' }

describe("the API's public content that admins make visible (task 14.14)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  let OWNER: SignedInUser
  let SWITCHER: SignedInUser
  let PREVIEWER: SignedInUser
  let PREVIEWER_WITHOUT_CODE: SignedInUser
  let OTHER_ADMIN: SignedInUser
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
    return { status: response.status, body: await response.json(), headers: response.headers }
  }

  const roleFor = async (name: string, permissions: string[]): Promise<string> =>
    roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body).id

  async function give(user: SignedInUser, roleId: string): Promise<void> {
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${roleId}`)).status).toBe(200)
  }

  const seen = async (user: SignedInUser | null): Promise<{ key: string; access: string }[]> =>
    contentAccessSchema.parse((await call(user, 'GET', '/site/content')).body).entries

  const set = (user: SignedInUser | null, visible: boolean, key: string = SOCIAL): ReturnType<typeof call> =>
    call(user, 'PUT', `/admin/content/${key}`, { visible })

  beforeAll(async () => {
    const test = await createTestDatabase('api_content_visibility')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    SWITCHER = await signedInWithSecondFactor(url, cognito, 'switcher@example.com')
    await give(SWITCHER, await roleFor('switchers', [PERMISSION.ContentVisibility]))
    PREVIEWER = await signedInWithSecondFactor(url, cognito, 'previewer@example.com')
    const previewers = await roleFor('previewers', [PERMISSION.ContentPreview])
    await give(PREVIEWER, previewers)
    // The same role, held by a session that did not pass the authenticator app's challenge: the admin area is closed to it, and so is a preview
    PREVIEWER_WITHOUT_CODE = await signedIn(url, cognito, 'no-code@example.com')
    await give(PREVIEWER_WITHOUT_CODE, previewers)
    OTHER_ADMIN = await signedInWithSecondFactor(url, cognito, 'other@example.com')
    await give(OTHER_ADMIN, await roleFor('others', [PERMISSION.ContentManage, PERMISSION.UsersView]))
    ANN = await signedIn(url, cognito, 'ann@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('hides every entry by default, from a visitor, a user and an admin who may not preview', async () => {
    expect(await seen(null)).toEqual([])
    expect(await seen(ANN)).toEqual([])
    expect(await seen(SWITCHER)).toEqual([])
    expect(await seen(OTHER_ADMIN)).toEqual([])
    const listed = contentStateListSchema.parse((await call(OWNER, 'GET', '/admin/content')).body)
    expect(listed.entries.map(({ key }) => key)).toEqual(CONTENT_KEYS)
    expect(listed.entries).toEqual(
      [SOCIAL, LIBRARY].map((key) => ({ key, visible: false, changedAt: null, changedBy: null }))
    )
  })

  it('gives the two permissions to the super-admin and to no other role by itself', async () => {
    const own = ownAccessSchema.parse((await call(OWNER, 'GET', '/account/access')).body)
    expect(own.permissions).toEqual(expect.arrayContaining([PERMISSION.ContentVisibility, PERMISSION.ContentPreview]))
    for (const other of [SWITCHER, PREVIEWER, OTHER_ADMIN]) {
      const held = ownAccessSchema.parse((await call(other, 'GET', '/account/access')).body).permissions
      expect(
        [PERMISSION.ContentVisibility, PERMISSION.ContentPreview].filter((each) => held.includes(each))
      ).toHaveLength(other === OTHER_ADMIN ? 0 : 1)
    }
  })

  it('shows every entry as a preview to an admin who holds content.preview, and to no one else', async () => {
    expect(await seen(OWNER)).toEqual([{ key: SOCIAL, access: 'preview' }, LIBRARY_PREVIEW])
    expect(await seen(PREVIEWER)).toEqual([{ key: SOCIAL, access: 'preview' }, LIBRARY_PREVIEW])
    expect(await seen(PREVIEWER_WITHOUT_CODE)).toEqual([])
    const answer = await call(PREVIEWER, 'GET', '/site/content')
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(answer.headers.get('vary')).toBe('Cookie')
  })

  it('stops previewing for an admin who is blocked, and for a session that ended', async () => {
    const blocked = await signedInWithSecondFactor(url, cognito, 'blocked@example.com')
    await give(blocked, await roleFor('blocked previewers', [PERMISSION.ContentPreview]))
    expect(await seen(blocked)).toEqual([{ key: SOCIAL, access: 'preview' }, LIBRARY_PREVIEW])
    await database.user.update({ where: { id: blocked.id }, data: { access: 'blocked' } })
    expect(await seen(blocked)).toEqual([])
    expect(await seen({ id: blocked.id, cookie: 'session=not-a-session' })).toEqual([])
  })

  it('lists the catalog to either permission and refuses everyone else', async () => {
    for (const admin of [SWITCHER, PREVIEWER]) expect((await call(admin, 'GET', '/admin/content')).status).toBe(200)
    expect((await call(OTHER_ADMIN, 'GET', '/admin/content')).status).toBe(403)
    expect((await call(PREVIEWER_WITHOUT_CODE, 'GET', '/admin/content')).status).toBe(403)
    expect((await call(ANN, 'GET', '/admin/content')).status).toBe(403)
    expect((await call(null, 'GET', '/admin/content')).status).toBe(401)
  })

  it('lets only content.visibility switch an entry', async () => {
    expect((await set(PREVIEWER, true)).status).toBe(403)
    expect((await set(OTHER_ADMIN, true)).status).toBe(403)
    expect((await set(ANN, true)).status).toBe(403)
    expect((await set(null, true)).status).toBe(401)
    expect(await seen(null)).toEqual([])
  })

  it('refuses a key that is not in the catalog and a body that is not a switch', async () => {
    expect((await set(SWITCHER, true, 'unknown-page')).status).toBe(404)
    expect((await call(SWITCHER, 'PUT', `/admin/content/${SOCIAL}`, { visible: 'yes' })).status).toBe(400)
    expect((await call(SWITCHER, 'PUT', `/admin/content/${SOCIAL}`, { visible: true, extra: 1 })).status).toBe(400)
    expect(await seen(null)).toEqual([])
  })

  it('makes an entry visible to everyone at once, and hides it again at once, with who and when', async () => {
    const made = contentStateSchema.parse((await set(SWITCHER, true)).body)
    expect(made).toMatchObject({
      key: SOCIAL,
      visible: true,
      changedBy: { id: SWITCHER.id, email: 'switcher@example.com' }
    })
    expect(made.changedAt).not.toBeNull()
    expect(await seen(null)).toEqual([{ key: SOCIAL, access: 'visible' }])
    expect(await seen(ANN)).toEqual([{ key: SOCIAL, access: 'visible' }])
    expect(await seen(PREVIEWER)).toEqual([{ key: SOCIAL, access: 'visible' }, LIBRARY_PREVIEW])

    const hidden = contentStateSchema.parse((await set(OWNER, false)).body)
    expect(hidden).toMatchObject({ visible: false, changedBy: { id: OWNER.id, email: 'owner@example.com' } })
    expect(await seen(null)).toEqual([])
    expect(await seen(ANN)).toEqual([])
    expect(await seen(PREVIEWER)).toEqual([{ key: SOCIAL, access: 'preview' }, LIBRARY_PREVIEW])
    const listed = contentStateListSchema.parse((await call(PREVIEWER, 'GET', '/admin/content')).body)
    // An admin who may only preview learns when it was switched, not by whom
    expect(listed.entries[0]).toMatchObject({ visible: false, changedBy: null })
    expect(listed.entries[0]?.changedAt).not.toBeNull()
    const switcher = contentStateListSchema.parse((await call(OWNER, 'GET', '/admin/content')).body)
    expect(switcher.entries[0]?.changedBy).toMatchObject({ id: OWNER.id })
  })

  it('keeps who changed an entry last as no one when their account is gone', async () => {
    expect((await set(SWITCHER, true)).status).toBe(200)
    await database.user.update({ where: { id: SWITCHER.id }, data: { email: null } })
    const listed = contentStateListSchema.parse((await call(OWNER, 'GET', '/admin/content')).body)
    expect(listed.entries[0]?.changedBy).toEqual({ id: SWITCHER.id, email: null })
    expect((await set(OWNER, false)).status).toBe(200)
  })

  it('keeps every change in the audit log, and a refused one out of it', async () => {
    const before = await database.auditEntry.count({ where: { action: AUDIT_ACTION.ContentVisibility } })
    expect((await set(PREVIEWER, true)).status).toBe(403)
    expect((await set(SWITCHER, true, 'unknown-page')).status).toBe(404)
    expect(await database.auditEntry.count({ where: { action: AUDIT_ACTION.ContentVisibility } })).toBe(before)

    expect((await set(OWNER, true)).status).toBe(200)
    expect((await set(OWNER, false)).status).toBe(200)
    const entries = await database.auditEntry.findMany({
      where: { action: AUDIT_ACTION.ContentVisibility },
      orderBy: { at: 'desc' },
      take: 2
    })
    expect(entries.map(({ change }) => change)).toEqual([{ visible: false }, { visible: true }])
    expect(
      entries.every(
        ({ actorId, targetType, targetId }) => actorId === OWNER.id && targetType === 'content' && targetId === SOCIAL
      )
    ).toBe(true)
  })
})
