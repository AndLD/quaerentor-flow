import { randomBytes } from 'node:crypto'
import { jest } from '@jest/globals'
import type { SendEmailCommand, SendEmailCommandOutput } from '@aws-sdk/client-sesv2'
import { emailQueue, emailSendOptions } from '@quaerentor/contracts'
import { NOTIFICATION_KIND, type Logger } from '@quaerentor/kernel'
import { EmailLog } from '../../src/notifications/application/email-log.js'
import { NotificationChoices } from '../../src/notifications/application/notification-choices.js'
import { NotificationEmails } from '../../src/notifications/application/notification-emails.js'
import { UnsubscribeLinks } from '../../src/notifications/application/unsubscribe-links.js'
import { SesEmailSender } from '../../src/notifications/infrastructure/ses-email-sender.js'
import { EmailConsumer } from '../../src/notifications/interfaces/email.consumer.js'
import { BullMqJobQueue } from '../../src/queue/index.js'
import { SymmetricSecretCipher } from '../../src/secrets/symmetric-secret-cipher.js'
import { MemoryChoices } from '../support/notifications/memory-notifications.js'
import { emailControls, MemoryEmailLog, MemoryRecipients } from '../support/notifications/memory-emails.js'

const ann = '00000000-0000-4000-8000-0000000000a1'
const SITE = 'https://news.example'
/** The tries of the emails, with the waits cut short: the real ones are an hour long. */
const FAST = { attempts: 3, backoffMs: 20 }

type Answer = () => Promise<SendEmailCommandOutput>

const refusal = (name: string, httpStatusCode: number): Error =>
  Object.assign(new Error('Identity ann@example.com is not verified'), { name, $metadata: { httpStatusCode } })

interface Setup {
  readonly calls: SendEmailCommand[]
  readonly store: MemoryEmailLog
  readonly errors: jest.Mock
  readonly send: (id: string, retry?: typeof FAST) => Promise<void>
}

/** The emails over the real queue, a sender of SES over a client that answers as told, and a log in memory. */
async function emailsOver(queue: BullMqJobQueue, answers: Answer[]): Promise<Setup> {
  const calls: SendEmailCommand[] = []
  const store = new MemoryEmailLog()
  const log = new EmailLog(store, { now: () => new Date('2026-12-27T10:00:00Z') }, () => randomBytes(8).toString('hex'))
  const errors = jest.fn()
  const logger: Logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: errors }
  const controls = emailControls(logger, { now: () => new Date('2026-12-27T10:00:00Z') })
  const sender = new SesEmailSender(
    {
      send: (command) => {
        calls.push(command)
        const answer = answers[calls.length - 1] ?? answers[answers.length - 1]
        return (answer as Answer)()
      }
    },
    { from: 'news@example.com', configurationSet: '' }
  )
  const emails = new NotificationEmails(
    new MemoryRecipients({ [ann]: { email: 'ann@example.com', language: 'en' } }),
    sender,
    log,
    new UnsubscribeLinks(new SymmetricSecretCipher(randomBytes(32).toString('base64url')), SITE),
    new NotificationChoices(new MemoryChoices(), () => Promise.resolve(false), true).whoWants,
    controls.switches,
    controls.counts,
    SITE,
    logger
  )
  await new EmailConsumer(queue, emails).onApplicationBootstrap()
  const send = (id: string, retry = FAST): Promise<void> =>
    queue.send(
      emailQueue,
      { userId: ann, template: NOTIFICATION_KIND.RunFailed, params: {} },
      { ...emailSendOptions(id), retry }
    )
  return { calls, store, errors, send }
}

async function eventually(done: () => Promise<boolean> | boolean): Promise<void> {
  for (let waited = 0; waited < 20_000; waited += 20) {
    if (await done()) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('the queue did not come to the state in time')
}

const taken: Answer = () => Promise.resolve({ MessageId: 'ses-1', $metadata: {} })

describe('the tries of an email on the real queue', () => {
  let queue: BullMqJobQueue
  let number = 0

  beforeEach(() => {
    number += 1
    queue = new BullMqJobQueue(
      process.env['TEST_REDIS_URL'] ?? '',
      `test-emails-${process.env['JEST_WORKER_ID'] ?? '1'}-${String(number)}`
    )
  })

  afterEach(async () => {
    await queue.close()
  })

  it('sends once after SES failed twice for a passing reason, and logs the one email', async () => {
    const { calls, store, send } = await emailsOver(queue, [
      () => Promise.reject(refusal('ServiceUnavailable', 503)),
      () => Promise.reject(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })),
      taken
    ])

    await send('email-passing')
    await eventually(() => store.kept.length === 1)
    await eventually(async () => !(await queue.holds(emailQueue, 'email-passing')))

    expect(calls).toHaveLength(3)
    expect(store.kept).toMatchObject([{ userId: ann, template: 'run.failed', messageId: 'ses-1' }])
    expect(await queue.counts(emailQueue)).toMatchObject({ failed: 0 })
  })

  it('does not try again a failure that lasts, and keeps the job among the failed ones with no address in its reason', async () => {
    const { calls, store, send } = await emailsOver(queue, [() => Promise.reject(refusal('MessageRejected', 400))])

    await send('email-lasting')
    await eventually(async () => (await queue.counts(emailQueue)).failed === 1)
    await new Promise((resolve) => setTimeout(resolve, 150))

    expect(calls).toHaveLength(1)
    expect(store.kept).toEqual([])
    const [dead] = await queue.deadLetters(emailQueue)
    expect(dead?.reason).toContain('SES refused an email: MessageRejected 400')
    expect(dead?.reason).not.toContain('example.com')
  })

  it('leaves the job among the failed ones after the last try of a failure that keeps passing', async () => {
    const { calls, store, send } = await emailsOver(queue, [
      () => Promise.reject(refusal('TooManyRequestsException', 429))
    ])

    await send('email-always-limited')
    await eventually(async () => (await queue.counts(emailQueue)).failed === 1)

    expect(calls).toHaveLength(FAST.attempts)
    expect(store.kept).toEqual([])
    expect((await queue.deadLetters(emailQueue))[0]?.reason).toContain('TooManyRequestsException 429')
  })

  it('sends no second email when the log of the emails fails after SES has taken the first', async () => {
    const { calls, store, errors, send } = await emailsOver(queue, [taken])
    store.add = () => Promise.reject(new Error('the store is away for ann@example.com'))

    await send('email-log-fails')
    await eventually(() => errors.mock.calls.length === 1)
    await eventually(async () => !(await queue.holds(emailQueue, 'email-log-fails')))
    await new Promise((resolve) => setTimeout(resolve, 150))

    expect(calls).toHaveLength(1)
    expect(await queue.counts(emailQueue)).toMatchObject({ failed: 0 })
  })
})
