import type { INestApplication } from '@nestjs/common'
import { apiErrorSchema } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { SUPER_ADMIN_ROLE_ID } from '@quaerentor/modules/access'
import { FAILED_SIGN_INS, type FailedSignIns } from '@quaerentor/modules/accounts'
import type { Database } from '@quaerentor/modules/database'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { createTestDatabase } from '../integration/support/test-database.js'
import { testServices } from '../support/services.js'
import { signedIn, stubIdentity } from '../support/signed-in.js'

// The end-to-end spec of the count of refused sign-ins (I-105): the API as it runs, the user pool's stub and a clock that the test moves.
// Needs Docker.

const LIMIT = 10
const KIND = 'admin.failed_sign_ins'

describe('the refused sign-ins through the API', () => {
  const cognito = new CognitoStub()
  let now = new Date('2026-12-24T10:00:00Z')
  const clock: Clock = { now: () => now }
  let app: INestApplication
  let database: Database
  let url: string
  let drop: () => Promise<void>
  // The countings that the answers did not wait for, each kept from its start until it is done
  const counting: Array<Promise<void>> = []
  let annId = ''
  let adminId = ''

  const signIn = (email: string, password: string): Promise<Response> =>
    fetch(`${url}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
      body: JSON.stringify({ email, password })
    })

  const refuseTimes = async (email: string, times: number): Promise<Array<[number, string]>> => {
    const answers: Array<[number, string]> = []
    for (let each = 0; each < times; each++) {
      const response = await signIn(email, 'wrong')
      answers.push([response.status, apiErrorSchema.parse(await response.json()).code])
      now = new Date(now.getTime() + 1_000)
    }
    return answers
  }

  // The counting is not waited for by the answer: it is read when every counting that was started is done, and not after a time that a loaded machine may pass
  const told = async (): Promise<Array<{ params: unknown; key: string }>> => {
    await Promise.all(counting.splice(0))
    return database.notification.findMany({
      where: { userId: adminId, kind: KIND },
      select: { params: true, key: true },
      orderBy: { at: 'asc' }
    })
  }

  beforeAll(async () => {
    await cognito.start()
    const test = await createTestDatabase('api_failed_sign_ins')
    database = test.database
    drop = test.drop
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), clock }))
    await app.listen(0)
    const failures = app.get<FailedSignIns>(FAILED_SIGN_INS)
    const refused = failures.refused.bind(failures)
    failures.refused = (email) => {
      const started = refused(email)
      counting.push(started)
      return started
    }
    url = await app.getUrl()
    annId = (await signedIn(url, cognito, 'ann@example.com')).id
    adminId = (await signedIn(url, cognito, 'boss@example.com')).id
    await database.userRole.create({ data: { userId: adminId, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: now } })
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('answers every refusal alike, tells the admins once of many on an account, and keeps no email or address', async () => {
    const known = await refuseTimes('ann@example.com', LIMIT + 5)
    const unknown = await refuseTimes('nobody@example.com', LIMIT + 5)

    expect(new Set([...known, ...unknown].map(([, code]) => code))).toEqual(new Set(['sign_in_refused']))
    expect(known).toEqual(unknown)
    const notices = await told()
    expect(notices).toHaveLength(1)
    expect(notices[0]?.params).toEqual({ name: annId })
    const kept = JSON.stringify([notices, await database.requestCount.findMany()])
    expect(kept).not.toMatch(/example\.com|203\.0\.113|ann@|nobody@/)
  })

  it('tells again of many that come after the refusals stopped', async () => {
    now = new Date(now.getTime() + 3_600_000)
    expect(await told()).toHaveLength(1)

    await refuseTimes('ann@example.com', LIMIT)

    expect(await told()).toHaveLength(2)
  })
})
