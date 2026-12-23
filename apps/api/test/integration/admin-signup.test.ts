import type { INestApplication } from '@nestjs/common'
import {
  admissionPreviewSchema,
  admissionResultSchema,
  emailQueue,
  PERMISSION,
  roleSchema,
  signUpSettingsSchema,
  waitingListSchema,
  waitlistGroupsSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const NONE = '00000000-0000-4000-8000-00000000ffff'

describe("the API's sign-up in the admin area", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  let OWNER: SignedInUser
  let MANAGER: SignedInUser
  let APPROVER: SignedInUser
  let VIEWER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser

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
    return { status: response.status, body: await response.json() }
  }

  async function grant(email: string, name: string, permissions: string[]): Promise<SignedInUser> {
    const admin = await signedInWithSecondFactor(url, cognito, email)
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${admin.id}/roles/${role.id}`)).status).toBe(200)
    return admin
  }

  /** Puts an account on the waiting list, as a first sign-in under the switches does. */
  const makeWait = async (user: SignedInUser): Promise<void> => {
    await database.user.update({ where: { id: user.id }, data: { access: 'waiting' } })
  }
  const accessOf = async (user: SignedInUser): Promise<string | undefined> =>
    (await database.user.findUnique({ where: { id: user.id } }))?.access

  beforeAll(async () => {
    const test = await createTestDatabase('api_admin_signup')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    MANAGER = await grant('manager@example.com', 'sign-up managers', [PERMISSION.SignupManage])
    APPROVER = await grant('approver@example.com', 'approvers', [PERMISSION.WaitlistApprove])
    VIEWER = await grant('viewer@example.com', 'viewers', [PERMISSION.UsersView])
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('answers the switches with what they count to either permission and to no one else', async () => {
    const settings = signUpSettingsSchema.parse((await call(MANAGER, 'GET', '/admin/signup')).body)
    expect(settings.switches).toEqual({ open: true, waitingList: false, cap: null })
    expect(settings.waiting).toBe(0)
    expect(settings.activeAccounts).toBeGreaterThanOrEqual(2)
    expect((await call(APPROVER, 'GET', '/admin/signup')).status).toBe(200)
    expect((await call(VIEWER, 'GET', '/admin/signup')).status).toBe(403)
    expect((await call(VIEWER, 'GET', '/admin/signup/waiting')).status).toBe(403)
    expect((await call(ANN, 'GET', '/admin/signup')).status).toBe(403)
    expect((await call(null, 'GET', '/admin/signup')).status).toBe(401)
  })

  it('sets the three switches at once for signup.manage, and refuses a cap that is not a whole number of 0 or more', async () => {
    const switches = { open: true, waitingList: true, cap: 0 }
    const saved = signUpSettingsSchema.parse((await call(MANAGER, 'PUT', '/admin/signup', switches)).body)
    expect(saved.switches).toEqual(switches)
    expect(signUpSettingsSchema.parse((await call(APPROVER, 'GET', '/admin/signup')).body).switches).toEqual(switches)

    for (const bad of [
      { open: true, waitingList: false, cap: -1 },
      { open: true, waitingList: false, cap: 1.5 },
      { open: true, waitingList: false, cap: 1_000_001 },
      { open: true, waitingList: false },
      { open: true, waitingList: false, cap: null, extra: 1 }
    ]) {
      expect((await call(MANAGER, 'PUT', '/admin/signup', bad)).status).toBe(400)
    }
    expect((await call(APPROVER, 'PUT', '/admin/signup', switches)).status).toBe(403)
    expect(signUpSettingsSchema.parse((await call(MANAGER, 'GET', '/admin/signup')).body).switches).toEqual(switches)

    await call(MANAGER, 'PUT', '/admin/signup', { open: false, waitingList: false, cap: null })
    expect(signUpSettingsSchema.parse((await call(MANAGER, 'GET', '/admin/signup')).body).switches.open).toBe(false)
    await call(MANAGER, 'PUT', '/admin/signup', { open: true, waitingList: true, cap: 0 })
  })

  it('lists the waiting, the longest-waiting first, and approves one past the cap, once', async () => {
    await makeWait(ANN)
    await new Promise((resolve) => setTimeout(resolve, 5))
    await makeWait(BOB)
    const list = waitingListSchema.parse((await call(APPROVER, 'GET', '/admin/signup/waiting')).body)
    expect(list.total).toBe(2)
    expect(list.people.map(({ email }) => email)).toEqual(['ann@example.com', 'bob@example.com'])

    // The cap is 0 and the waiting list is on: the approval is past both
    const after = waitingListSchema.parse(
      (await call(APPROVER, 'PUT', `/admin/signup/waiting/${ANN.id}/approval`)).body
    )
    expect(after.people.map(({ email }) => email)).toEqual(['bob@example.com'])
    expect(await accessOf(ANN)).toBe('active')
    expect(signUpSettingsSchema.parse((await call(MANAGER, 'GET', '/admin/signup')).body).waiting).toBe(1)

    expect((await call(APPROVER, 'PUT', `/admin/signup/waiting/${ANN.id}/approval`)).status).toBe(404)
    expect((await call(APPROVER, 'PUT', `/admin/signup/waiting/${NONE}/approval`)).status).toBe(404)
    expect((await call(APPROVER, 'PUT', '/admin/signup/waiting/not-an-id/approval')).status).toBe(404)
    expect((await call(MANAGER, 'PUT', `/admin/signup/waiting/${BOB.id}/approval`)).status).toBe(403)
    expect(await accessOf(BOB)).toBe('waiting')
  })

  it('removes a person who waits for signup.manage only: their record goes, an active one, an admin and a stranger stay', async () => {
    expect((await call(APPROVER, 'DELETE', `/admin/signup/waiting/${BOB.id}`)).status).toBe(403)
    expect(await accessOf(BOB)).toBe('waiting')

    expect((await call(MANAGER, 'DELETE', `/admin/signup/waiting/${ANN.id}`)).status).toBe(404)
    expect(await accessOf(ANN)).toBe('active')
    expect((await call(MANAGER, 'DELETE', `/admin/signup/waiting/${NONE}`)).status).toBe(404)
    expect((await call(MANAGER, 'DELETE', '/admin/signup/waiting/not-an-id')).status).toBe(404)
    await makeWait(VIEWER)
    const sessions = await database.session.count({ where: { userId: VIEWER.id } })
    expect(sessions).toBeGreaterThan(0)
    expect((await call(MANAGER, 'DELETE', `/admin/signup/waiting/${VIEWER.id}`)).status).toBe(404)
    expect(await accessOf(VIEWER)).toBe('waiting')
    // A refused removal ends no session
    expect(await database.session.count({ where: { userId: VIEWER.id } })).toBe(sessions)
    await database.user.update({ where: { id: VIEWER.id }, data: { access: 'active' } })

    const removed = waitingListSchema.parse((await call(MANAGER, 'DELETE', `/admin/signup/waiting/${BOB.id}`)).body)
    expect(removed).toEqual({ people: [], total: 0 })
    expect(await database.user.findUnique({ where: { id: BOB.id } })).toBeNull()
    expect(await database.session.count({ where: { userId: BOB.id } })).toBe(0)
  })

  describe('letting in the next people by a number (task 13.16)', () => {
    const hour = 3_600_000
    let people: SignedInUser[]

    const approvals = (): Promise<{ targetId: string | null; actorId: string | null; change: unknown }[]> =>
      database.auditEntry.findMany({
        where: { action: 'waitlist.approve', targetId: { in: people.map(({ id }) => id) } },
        select: { targetId: true, actorId: true, change: true }
      })

    beforeAll(async () => {
      people = []
      for (const name of ['p1', 'p2', 'p3', 'p4', 'p5']) {
        people.push(await signedIn(url, cognito, `${name}@example.com`))
      }
      // The first waited longest; the third has no proof of their email
      for (const [n, person] of people.entries()) {
        await database.user.update({
          where: { id: person.id },
          data: {
            access: 'waiting',
            createdAt: new Date(Date.now() - (10 - n) * hour),
            emailConfirmed: n !== 2
          }
        })
      }
    })

    const emailsOf = (list: { people: { email: string | null }[] }): (string | null)[] =>
      list.people.map(({ email }) => email)

    it('takes only a whole number from 1, and only from waitlist.approve', async () => {
      for (const path of ['/admin/signup/waiting/preview', '/admin/signup/waiting/admission']) {
        for (const bad of [{ count: 0 }, { count: -1 }, { count: 1.5 }, { count: '2' }, {}, { count: 2, extra: 1 }]) {
          expect((await call(APPROVER, 'POST', path, bad)).status).toBe(400)
        }
        expect((await call(MANAGER, 'POST', path, { count: 1 })).status).toBe(403)
        expect((await call(ANN, 'POST', path, { count: 1 })).status).toBe(403)
        expect((await call(null, 'POST', path, { count: 1 })).status).toBe(401)
      }
      expect(await database.user.count({ where: { access: 'waiting' } })).toBe(5)
    })

    it('says before anything happens who a number lets in, the longest-waiting first, and changes nothing', async () => {
      const some = admissionPreviewSchema.parse(
        (await call(APPROVER, 'POST', '/admin/signup/waiting/preview', { count: 2 })).body
      )
      expect(some).toMatchObject({ requested: 2, letIn: 2, everyone: false, passedOver: 1 })
      expect(emailsOf(some)).toEqual(['p1@example.com', 'p2@example.com'])

      // Above those who can be let in: all of them, and the person without a proof of their email is not one
      const all = admissionPreviewSchema.parse(
        (await call(APPROVER, 'POST', '/admin/signup/waiting/preview', { count: 1000 })).body
      )
      expect(all).toMatchObject({ requested: 1000, letIn: 4, everyone: true, passedOver: 1 })
      expect(emailsOf(all)).toEqual(['p1@example.com', 'p2@example.com', 'p4@example.com', 'p5@example.com'])
      expect(await database.user.count({ where: { access: 'waiting' } })).toBe(5)
    })

    it('lets in a group of 2 of 5, each with an email, an entry of the audit log and the group, and shows the group', async () => {
      const result = admissionResultSchema.parse(
        (await call(APPROVER, 'POST', '/admin/signup/waiting/admission', { count: 2 })).body
      )
      expect(result).toMatchObject({ admitted: 2, failed: [], taken: 0 })
      expect(result.waiting.total).toBe(3)
      expect(emailsOf(result.waiting)).toEqual(['p3@example.com', 'p4@example.com', 'p5@example.com'])
      const [group] = result.groups
      expect(group).toMatchObject({ requested: 2, size: 2, firstPost: 0, realWork: 0 })

      const [first, second] = people
      expect(await accessOf(first as SignedInUser)).toBe('active')
      expect(await accessOf(second as SignedInUser)).toBe('active')
      for (const person of [first, second]) {
        const id = (person as SignedInUser).id
        expect(await queue.holds(emailQueue, `email-approval-${id}`)).toBe(true)
      }
      expect(await queue.holds(emailQueue, `email-approval-${(people[3] as SignedInUser).id}`)).toBe(false)

      const entries = await approvals()
      expect(entries.map(({ targetId }) => targetId).sort()).toEqual([first?.id, second?.id].sort())
      for (const entry of entries) expect(entry).toMatchObject({ actorId: APPROVER.id, change: { group: group?.id } })

      // What the group's people did is read from their marks
      await database.setupMark.createMany({
        data: [
          { userId: (first as SignedInUser).id, step: 'post-seen', at: new Date() },
          { userId: (first as SignedInUser).id, step: 'real-work-chosen', at: new Date() },
          { userId: (second as SignedInUser).id, step: 'post-seen', at: new Date() }
        ]
      })
      const groups = waitlistGroupsSchema.parse((await call(MANAGER, 'GET', '/admin/signup/groups')).body)
      expect(groups.groups).toMatchObject([{ id: group?.id, size: 2, firstPost: 2, realWork: 1 }])
      expect((await call(VIEWER, 'GET', '/admin/signup/groups')).status).toBe(403)
    })

    it('lets two admins who press at once let nobody in twice, and keeps a group for what each did', async () => {
      const [one, other] = await Promise.all([
        call(APPROVER, 'POST', '/admin/signup/waiting/admission', { count: 2 }),
        call(OWNER, 'POST', '/admin/signup/waiting/admission', { count: 2 })
      ])
      const results = [one, other].map(({ body }) => admissionResultSchema.parse(body))
      // p4 and p5 are the only ones left to let in: between the two, each is let in once
      expect(results.reduce((sum, { admitted }) => sum + admitted, 0)).toBe(2)
      expect(results.reduce((sum, { admitted, taken }) => sum + admitted + taken, 0)).toBeGreaterThanOrEqual(2)
      for (const person of people.slice(3)) {
        expect(await accessOf(person)).toBe('active')
        expect(await queue.holds(emailQueue, `email-approval-${person.id}`)).toBe(true)
      }
      const entries = await approvals()
      expect(entries).toHaveLength(4)
      expect(new Set(entries.map(({ targetId }) => targetId)).size).toBe(4)
      const groups = waitlistGroupsSchema.parse((await call(OWNER, 'GET', '/admin/signup/groups')).body).groups
      expect(groups.reduce((sum, { size }) => sum + size, 0)).toBe(4)
    })

    it('lets in nobody whose email is not confirmed, and keeps no group for a number that lets in no one', async () => {
      const result = admissionResultSchema.parse(
        (await call(APPROVER, 'POST', '/admin/signup/waiting/admission', { count: 99 })).body
      )
      expect(result).toMatchObject({ admitted: 0, failed: [], taken: 0 })
      expect(emailsOf(result.waiting)).toEqual(['p3@example.com'])
      expect(await accessOf(people[2] as SignedInUser)).toBe('waiting')
      expect(result.groups.reduce((sum, { size }) => sum + size, 0)).toBe(4)
    })
  })
})
