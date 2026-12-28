import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  apiErrorSchema,
  LEGAL_VERSIONS,
  legalAcceptanceSchema,
  legalAdminSchema,
  legalNoticeSchema,
  legalPageSchema,
  legalPublishedSchema,
  type NotificationList,
  PERMISSION,
  roleSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const text = (
  title: string
): { title: string; lead: string; sections: { heading: string; paragraphs: string[] }[] } => ({
  title,
  lead: `${title}: lead`,
  sections: [{ heading: '1. One', paragraphs: ['A paragraph.'] }]
})
const texts = (title: string): { uk: ReturnType<typeof text>; en: ReturnType<typeof text> } => ({
  uk: text(`${title} (uk)`),
  en: text(`${title} (en)`)
})
const summary = { uk: 'Що змінилося', en: 'What changed' }
const inDays = (days: number): string => new Date(Date.now() + days * 86_400_000).toISOString()

// Needs Docker. The clock is the real one: a version "now" is in force when the next call reads it.
describe("the API's legal pages in the admin area (task 14.11)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let ANN: SignedInUser
  const cognito = new CognitoStub()

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user !== null && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json() }
  }

  const code = (answer: { body: unknown }): string => apiErrorSchema.parse(answer.body).code
  const versionsOf = async (document: string): Promise<string[]> =>
    legalAdminSchema
      .parse((await call(OWNER, 'GET', '/admin/legal')).body)
      .documents.filter((entry) => entry.document === document)
      .flatMap((entry) => entry.versions.map((one) => `${one.version}:${one.status}`))

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_legal')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    ANN = await signedIn(url, cognito, 'ann@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'watchers', permissions: [PERMISSION.DashboardView] })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${VIEWER.id}/roles/${role.id}`)).status).toBe(200)
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('lets only legal.manage read or change the versions', async () => {
    for (const [method, path, body] of [
      ['GET', '/admin/legal'],
      ['POST', '/admin/legal/terms', { texts: texts('T'), summary }],
      ['DELETE', '/admin/legal/terms/2026-12-22']
    ] as const) {
      expect(code(await call(VIEWER, method, path, body))).toBe('permission_missing')
    }
  })

  it('starts with the first version of each page, in force, and the text of it is the website’s', async () => {
    expect(await versionsOf('terms')).toEqual([`${LEGAL_VERSIONS.terms}:in_force`])
    expect(await versionsOf('cookies')).toEqual([`${LEGAL_VERSIONS.cookies}:in_force`])
    const page = legalPageSchema.parse((await call(null, 'GET', '/legal/privacy')).body)
    expect(page).toMatchObject({ version: LEGAL_VERSIONS.privacy, texts: null })
    expect((await call(null, 'GET', '/legal/imprint')).status).toBe(404)
  })

  it('asks every user to accept a published version, and not for the cookie notice', async () => {
    expect(legalAcceptanceSchema.parse((await call(ANN, 'POST', '/account/legal')).body).accepted).toBe(true)

    const cookies = legalPublishedSchema.parse(
      (await call(OWNER, 'POST', '/admin/legal/cookies', { texts: texts('C2'), summary })).body
    )
    expect(legalAcceptanceSchema.parse((await call(ANN, 'GET', '/account/legal')).body).accepted).toBe(true)
    expect(legalNoticeSchema.parse((await call(null, 'GET', '/legal')).body).versions.cookies).toBe(cookies.version)

    const terms = legalPublishedSchema.parse(
      (await call(OWNER, 'POST', '/admin/legal/terms', { texts: texts('T2'), summary })).body
    )
    const asked = legalAcceptanceSchema.parse((await call(ANN, 'GET', '/account/legal')).body)
    expect(asked).toMatchObject({
      accepted: false,
      versions: { terms: terms.version, privacy: LEGAL_VERSIONS.privacy }
    })
    expect(legalPageSchema.parse((await call(null, 'GET', '/legal/terms')).body)).toMatchObject({
      version: terms.version,
      texts: texts('T2')
    })

    expect(legalAcceptanceSchema.parse((await call(ANN, 'POST', '/account/legal')).body).accepted).toBe(true)
    const ann = (await database.legalAcceptance.findMany({ where: { userId: ANN.id, document: 'terms' } })).map(
      (row) => row.version
    )
    expect(ann.sort()).toEqual([LEGAL_VERSIONS.terms, terms.version].sort())
    expect(await versionsOf('terms')).toEqual([`${terms.version}:in_force`, `${LEGAL_VERSIONS.terms}:replaced`])
    const counted = legalAdminSchema.parse((await call(OWNER, 'GET', '/admin/legal')).body)
    expect(counted.documents[0]?.versions.map((entry) => entry.acceptedBy)).toEqual([1, 1])
    expect(counted.activeUsers).toBeGreaterThanOrEqual(2)
  })

  it('takes a new version of the privacy policy in all six languages, as long as the website’s own texts are (I-232)', async () => {
    const written = Object.fromEntries(
      ['uk', 'en', 'ru', 'fr', 'de', 'pl'].map((language) => {
        const { title, lead, sections } = JSON.parse(
          readFileSync(new URL(`../../../web/src/content/legal/privacy.${language}.json`, import.meta.url), 'utf8')
        ) as { title: string; lead: string; sections: unknown[] }
        return [language, { title, lead, sections }]
      })
    )
    expect(JSON.stringify(written).length).toBeGreaterThan(100_000)

    const published = await call(OWNER, 'POST', '/admin/legal/privacy', {
      texts: written,
      summary,
      effectiveAt: inDays(5)
    })
    expect(published.status).toBe(201)
    const version = legalPublishedSchema.parse(published.body).version
    expect((await call(OWNER, 'DELETE', `/admin/legal/privacy/${version}`)).status).toBe(200)
  })

  it('holds a scheduled version back, cancels it, and keeps one that took effect', async () => {
    const scheduled = legalPublishedSchema.parse(
      (await call(OWNER, 'POST', '/admin/legal/privacy', { texts: texts('P2'), summary, effectiveAt: inDays(3) })).body
    )
    expect(await versionsOf('privacy')).toEqual([
      `${scheduled.version}:scheduled`,
      `${LEGAL_VERSIONS.privacy}:in_force`
    ])
    expect(legalAcceptanceSchema.parse((await call(ANN, 'GET', '/account/legal')).body).accepted).toBe(true)

    expect((await call(OWNER, 'DELETE', `/admin/legal/privacy/${scheduled.version}`)).status).toBe(200)
    expect(await versionsOf('privacy')).toEqual([`${LEGAL_VERSIONS.privacy}:in_force`])

    expect((await call(OWNER, 'DELETE', `/admin/legal/privacy/${LEGAL_VERSIONS.privacy}`)).status).toBe(409)
    expect((await call(OWNER, 'DELETE', '/admin/legal/privacy/1999-01-01')).status).toBe(404)
    expect((await call(OWNER, 'DELETE', '/admin/legal/imprint/2026-01-01')).status).toBe(404)
  })

  it('tells every user once of a new version, with its summary, and tells that it is cancelled, but never of a first version', async () => {
    const legalNotes = async (user: SignedInUser): Promise<{ kind: string; params: Record<string, unknown> }[]> =>
      ((await call(user, 'POST', '/notifications/search', {})).body as NotificationList).items.filter(({ kind }) =>
        kind.startsWith('account.terms_change')
      )
    const of = async (user: SignedInUser, document: string, version: string): Promise<string[]> =>
      (await legalNotes(user))
        .filter(({ params }) => params['document'] === document && params['version'] === version)
        .map(({ kind }) => kind)
        .sort()
    const before = (await legalNotes(ANN)).length

    const scheduled = legalPublishedSchema.parse(
      (await call(OWNER, 'POST', '/admin/legal/cookies', { texts: texts('C3'), summary, effectiveAt: inDays(7) })).body
    )

    // Every active user is told, the admin who published it too, with the summary in both languages and the time
    expect(await of(ANN, 'cookies', scheduled.version)).toEqual(['account.terms_changed'])
    expect(await of(OWNER, 'cookies', scheduled.version)).toEqual(['account.terms_changed'])
    expect((await legalNotes(ANN)).find(({ params }) => params['version'] === scheduled.version)?.params).toEqual({
      document: 'cookies',
      version: scheduled.version,
      effectiveAt: scheduled.effectiveAt,
      ...summary
    })

    // A cancelled version is told as cancelled, once; the first versions were told of nobody
    expect((await call(OWNER, 'DELETE', `/admin/legal/cookies/${scheduled.version}`)).status).toBe(200)
    expect(await of(ANN, 'cookies', scheduled.version)).toEqual([
      'account.terms_change_cancelled',
      'account.terms_changed'
    ])
    expect((await call(OWNER, 'DELETE', `/admin/legal/cookies/${scheduled.version}`)).status).toBe(404)
    expect(await of(ANN, 'cookies', scheduled.version)).toHaveLength(2)
    expect((await legalNotes(ANN)).length).toBe(before + 2)
    expect(await of(ANN, 'cookies', LEGAL_VERSIONS.cookies)).toEqual([])

    // The same version published again is a new version for the users: it is told again
    await call(OWNER, 'POST', '/admin/legal/cookies', {
      texts: texts('C3'),
      summary,
      effectiveAt: scheduled.effectiveAt
    })
    expect(await of(ANN, 'cookies', scheduled.version)).toHaveLength(3)
    await call(OWNER, 'DELETE', `/admin/legal/cookies/${scheduled.version}`)
  })

  it('refuses a time before the newest version, a time too far ahead, and a text that is not whole', async () => {
    await call(OWNER, 'POST', '/admin/legal/privacy', { texts: texts('P3'), summary, effectiveAt: inDays(5) })

    expect(
      (await call(OWNER, 'POST', '/admin/legal/privacy', { texts: texts('P4'), summary, effectiveAt: inDays(4) }))
        .status
    ).toBe(409)
    expect(
      (await call(OWNER, 'POST', '/admin/legal/privacy', { texts: texts('P4'), summary, effectiveAt: inDays(200) }))
        .status
    ).toBe(422)
    expect((await call(OWNER, 'POST', '/admin/legal/imprint', { texts: texts('X'), summary })).status).toBe(404)
    for (const bad of [
      { texts: { uk: text('only uk') }, summary },
      { texts: texts('T'), summary: { uk: '', en: 'x' } },
      { texts: { ...texts('T'), en: { ...text('T'), sections: [] } }, summary }
    ]) {
      expect((await call(OWNER, 'POST', '/admin/legal/terms', bad)).status).toBe(400)
    }
  })

  it('keeps the audit of each publication and cancellation, with the summary and never the texts', async () => {
    const entries = await database.auditEntry.findMany({ where: { targetType: 'legal' } })
    const actions = entries.map((entry) => entry.action)
    expect(actions.filter((action) => action === 'legal.publish').length).toBeGreaterThanOrEqual(4)
    expect(actions).toContain('legal.cancel')
    const published = entries.find((entry) => entry.action === 'legal.publish')
    expect(JSON.stringify(published?.change)).toContain('What changed')
    expect(JSON.stringify(entries.map((entry) => entry.change))).not.toContain('A paragraph.')
  })
})
