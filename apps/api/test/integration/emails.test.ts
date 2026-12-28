import { jest } from '@jest/globals'
import type { INestApplication } from '@nestjs/common'
import { type EmailLogList, emailLogListSchema, type NotificationSettings } from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import {
  signedMessage,
  TEST_CERTIFICATE_URL,
  TEST_TOPIC,
  testCertificate
} from '../../../../packages/modules/test/support/notifications/sns-signing.js'
import { RecordingSender } from '../../../../packages/modules/test/support/notifications/memory-emails.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const SECRET = 'subscription-secret'
const SNS = testCertificate(new Date(Date.now() - 86_400_000), new Date(Date.now() + 365 * 86_400_000))
const BASIC = `Basic ${Buffer.from(`sns:${SECRET}`).toString('base64')}`

describe('the emails of the notifications', () => {
  let app: INestApplication
  let url: string
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const sender = new RecordingSender()

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown,
    status = 200,
    headers: Record<string, string> = { 'content-type': 'application/json' }
  ): Promise<unknown> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { ...headers, ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) })
    })
    expect([path, response.status]).toEqual([path, status])
    return response.json().catch(() => ({}))
  }

  const limitsOf = (user: SignedInUser): Promise<unknown> =>
    call(OWNER, 'PUT', `/admin/users/${user.id}/limits`, {
      bots: null,
      topicsPerBot: null,
      runsPer24Hours: null,
      fixedItemsPerBot: null,
      retentionDays: null,
      dataRequestTestsPerDay: null,
      sentenceLength: null,
      guestsPerBot: null
    })
  const sentTo = (email: string): number => sender.sent.filter(({ to }) => to === email).length
  const logOf = async (status?: string): Promise<EmailLogList> =>
    emailLogListSchema.parse(await call(OWNER, 'POST', '/admin/emails/search', status === undefined ? {} : { status }))
  /** What SNS posts: the event in a message of the service's topic, signed by the key whose certificate Amazon's host gives. */
  const sns = (event: unknown, topic = TEST_TOPIC): string =>
    JSON.stringify(
      signedMessage(SNS.privateKey, { Type: 'Notification', Message: JSON.stringify(event), TopicArn: topic })
    )
  const post = (text: string, authorization?: string, status = 200): Promise<unknown> =>
    call(null, 'POST', '/notifications/email-events', text, status, {
      'content-type': 'text/plain; charset=UTF-8',
      ...(authorization !== undefined && { authorization })
    })

  beforeAll(async () => {
    // Amazon's host is not reached: the certificate comes from the test's own, and every other address goes where it went
    const fetched = globalThis.fetch
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) =>
        input === TEST_CERTIFICATE_URL ? Promise.resolve(new Response(SNS.pem)) : fetched(input, init)
      )
    const test = await createTestDatabase('api_emails')
    drop = test.drop
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({
        database: test.database,
        identity: stubIdentity(cognito),
        queue,
        emails: sender,
        siteUrl: 'https://news.example',
        emailEventsSecret: SECRET,
        emailEventsTopic: TEST_TOPIC
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    await queue.runPending()
    sender.sent.length = 0
  })

  afterAll(async () => {
    jest.restoreAllMocks()
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('sends the email of a notification through the sender, with a link that stops its group, and logs it for the admins', async () => {
    await limitsOf(ANN)
    await queue.runPending()

    expect(sender.sent).toHaveLength(1)
    const [email] = sender.sent
    expect(email).toMatchObject({ to: 'ann@example.com' })
    expect(email?.unsubscribeUrl).toMatch(/^https:\/\/news\.example\/api\/notifications\/unsubscribe\?token=/)
    expect(email?.text).toContain('https://news.example/')
    const log = await logOf()
    expect(log.entries).toMatchObject([{ template: 'account.limits_changed', status: 'sent', userId: ANN.id }])
    expect(JSON.stringify(log)).not.toContain('@')
    await call(ANN, 'POST', '/admin/emails/search', {}, 403)
  })

  it('stops the emails of a group at the one click of a mail program, for that user alone, and tells the website all the same', async () => {
    const unsubscribeUrl = sender.sent[0]?.unsubscribeUrl
    const address = new URL(String(unsubscribeUrl))
    const token = address.searchParams.get('token') ?? ''
    // A person who is not their own: the id of another before the same sealed group
    const forged = `${BOB.id}.${token.slice(token.indexOf('.') + 1)}`
    await call(
      null,
      'POST',
      `/notifications/unsubscribe?token=${encodeURIComponent(forged)}`,
      'List-Unsubscribe=One-Click',
      404,
      {
        'content-type': 'application/x-www-form-urlencoded'
      }
    )
    await call(null, 'POST', '/notifications/unsubscribe', { token: 'nonsense' }, 404)
    await call(null, 'POST', '/notifications/unsubscribe', {}, 404)

    expect(
      await call(
        null,
        'POST',
        `${address.pathname.replace('/api', '')}${address.search}`,
        'List-Unsubscribe=One-Click',
        200,
        {
          'content-type': 'application/x-www-form-urlencoded'
        }
      )
    ).toEqual({ group: 'account' })

    sender.sent.length = 0
    await limitsOf(ANN)
    await limitsOf(BOB)
    await queue.runPending()
    expect([sentTo('ann@example.com'), sentTo('bob@example.com')]).toEqual([0, 1])
    const own = (await call(ANN, 'GET', '/notifications/settings')) as NotificationSettings
    expect(own.groups.find(({ group }) => group === 'account')).toMatchObject({ app: true, email: false })
    const theirs = (await call(BOB, 'GET', '/notifications/settings')) as NotificationSettings
    expect(theirs.groups.find(({ group }) => group === 'account')).toMatchObject({ app: true, email: true })
    expect(own.emailsSent).toBe(true)
  })

  it('stops the group from the page with the token in the body, when the person switched it on again', async () => {
    const choice = { scope: 'group', group: 'account', channel: 'email', enabled: true }
    expect(
      ((await call(ANN, 'PUT', '/notifications/settings', choice)) as NotificationSettings).groups[2]
    ).toMatchObject({
      email: true
    })
    sender.sent.length = 0
    await limitsOf(ANN)
    await queue.runPending()
    expect(sentTo('ann@example.com')).toBe(1)
    const token = new URL(String(sender.sent[0]?.unsubscribeUrl)).searchParams.get('token')

    expect(await call(null, 'POST', '/notifications/unsubscribe', { token })).toEqual({ group: 'account' })

    sender.sent.length = 0
    await limitsOf(ANN)
    await queue.runPending()
    expect(sentTo('ann@example.com')).toBe(0)
  })

  it('records the bounce and the complaint that SES tells by SNS, from the subscription that holds the secret alone', async () => {
    const [first] = (await logOf()).entries
    expect(first?.status).toBe('sent')
    // The first email of the run, which the sender named m1
    const messageId = 'm1'
    const event = {
      eventType: 'Bounce',
      mail: { messageId },
      bounce: { bounceType: 'Permanent', bounceSubType: 'General' }
    }

    await post(sns(event), undefined, 401)
    await post(sns(event), 'Basic bm9uZTpub25l', 401)
    // A post with the password that is not a message of the topic signed by Amazon is refused, whatever it says
    await post(JSON.stringify({ Type: 'Notification', Message: JSON.stringify(event) }), BASIC, 403)
    await post(sns(event, 'arn:aws:sns:eu-central-1:999999999999:another'), BASIC, 403)
    await post(
      sns(event).replace(/"Signature":"(.)/, (_all, first: string) => `"Signature":"${first === 'A' ? 'B' : 'A'}`),
      BASIC,
      403
    )
    await post('not json', BASIC, 403)
    expect((await logOf('bounced')).entries).toHaveLength(0)
    await post(sns(event), BASIC)

    expect((await logOf('bounced')).entries).toMatchObject([{ status: 'bounced', detail: 'Permanent General' }])
    await post(
      sns({ eventType: 'Complaint', mail: { messageId }, complaint: { complaintFeedbackType: 'abuse' } }),
      BASIC
    )
    expect((await logOf('complained')).entries).toHaveLength(1)
    expect((await logOf('bounced')).entries).toHaveLength(0)
  })
})
