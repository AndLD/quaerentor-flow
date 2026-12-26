import { randomBytes } from 'node:crypto'
import { Readable } from 'node:stream'
import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common'
import { jest } from '@jest/globals'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { EmailLog } from '../../src/notifications/application/email-log.js'
import { NotificationChoices } from '../../src/notifications/application/notification-choices.js'
import { UnsubscribeLinks } from '../../src/notifications/application/unsubscribe-links.js'
import { EmailConsumer } from '../../src/notifications/interfaces/email.consumer.js'
import { EmailEventsController } from '../../src/notifications/interfaces/email-events.controller.js'
import { EmailLogController } from '../../src/notifications/interfaces/email-log.controller.js'
import { UnsubscribeController } from '../../src/notifications/interfaces/unsubscribe.controller.js'
import { SymmetricSecretCipher } from '../../src/secrets/symmetric-secret-cipher.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { MemoryChoices } from '../support/notifications/memory-notifications.js'
import { MemoryEmailLog } from '../support/notifications/memory-emails.js'
import { emailQueue } from '@quaerentor/contracts'
import { changedRecord } from '../support/changed-record.js'

const ann = '00000000-0000-4000-8000-0000000000a1'
const bob = '00000000-0000-4000-8000-0000000000b1'

describe('the link that stops a group of emails', () => {
  const links = new UnsubscribeLinks(
    new SymmetricSecretCipher(randomBytes(32).toString('base64url')),
    'https://news.example'
  )

  function setUp(admin = false): {
    repository: MemoryChoices
    controller: UnsubscribeController
    choices: NotificationChoices
  } {
    const repository = new MemoryChoices()
    const choices = new NotificationChoices(repository, () => Promise.resolve(admin), false)
    return { repository, controller: new UnsubscribeController(links, choices), choices }
  }

  it('switches the emails of the group off for the user of its token, from the address or from the body', async () => {
    const { controller, repository, choices } = setUp()

    await expect(
      controller.unsubscribe(links.tokenOf(ann, 'bots_and_runs'), 'List-Unsubscribe=One-Click')
    ).resolves.toEqual({ group: 'bots_and_runs' })
    await expect(controller.unsubscribe(undefined, { token: links.tokenOf(bob, 'shared_bots') })).resolves.toEqual({
      group: 'shared_bots'
    })

    expect(repository.kept).toEqual([
      { userId: ann, channel: 'email', scope: 'group', target: 'bots_and_runs', enabled: false },
      { userId: bob, channel: 'email', scope: 'group', target: 'shared_bots', enabled: false }
    ])
    // Only the emails: the website still tells them
    await expect(choices.whoWants([ann, bob], 'run.failed', 'app')).resolves.toEqual([ann, bob])
    await expect(choices.whoWants([ann, bob], 'run.failed', 'email')).resolves.toEqual([bob])
  })

  it('changes no one else’s settings: a token that is not the service’s, or is changed, or has no group to switch, is not found', async () => {
    const { controller, repository } = setUp()
    const token = links.tokenOf(ann, 'account')

    for (const bad of [
      undefined,
      '',
      'nonsense',
      `${bob}.${token.slice(37)}`,
      changedRecord(token),
      links.tokenOf(ann, 'security'),
      links.tokenOf(ann, 'admin')
    ])
      await expect(controller.unsubscribe(bad, bad === undefined ? {} : undefined)).rejects.toBeInstanceOf(
        NotFoundException
      )
    await expect(controller.unsubscribe(undefined, { other: token })).rejects.toBeInstanceOf(NotFoundException)
    expect(repository.kept).toEqual([])
  })
})

describe('the events of SES', () => {
  const take = jest.fn<(body: string) => Promise<boolean>>(() => Promise.resolve(true))
  const request = (text: string): never => Readable.from([Buffer.from(text)]) as never
  const basic = (secret: string): string => `Basic ${Buffer.from(`sns:${secret}`).toString('base64')}`

  const setHeader = jest.fn<(name: string, value: string) => void>()
  const response = { setHeader }

  beforeEach(() => {
    take.mockClear()
    setHeader.mockClear()
  })

  it('are not there without a secret', async () => {
    const controller = new EmailEventsController({ take } as never, '')

    await expect(controller.take(request('{}'), basic(''), response)).rejects.toBeInstanceOf(NotFoundException)
    expect(take).not.toHaveBeenCalled()
  })

  it('are taken from the subscription that holds the secret, as the text SNS posts', async () => {
    const controller = new EmailEventsController({ take } as never, 'the-secret')

    await expect(controller.take(request('{"Type":"Notification"}'), basic('the-secret'), response)).resolves.toEqual(
      {}
    )

    expect(take).toHaveBeenCalledWith('{"Type":"Notification"}')
  })

  it('are refused to a post that is not a message of SNS that passed the check, though its password is right', async () => {
    const controller = new EmailEventsController({ take } as never, 'the-secret')
    take.mockResolvedValueOnce(false)

    await expect(controller.take(request('{}'), basic('the-secret'), response)).rejects.toBeInstanceOf(
      ForbiddenException
    )
  })

  it('are refused to a post with no password, or another', async () => {
    const controller = new EmailEventsController({ take } as never, 'the-secret')

    for (const authorization of [undefined, '', basic('another'), 'Basic', 'Bearer the-secret']) {
      setHeader.mockClear()
      await expect(controller.take(request('{}'), authorization, response)).rejects.toBeInstanceOf(
        UnauthorizedException
      )
      // SNS sends the address's password only after a refusal that names the scheme
      expect(setHeader).toHaveBeenCalledWith('WWW-Authenticate', 'Basic realm="sns"')
    }
    expect(take).not.toHaveBeenCalled()
  })

  it('are read up to a limit, so that a big post is cut', async () => {
    const controller = new EmailEventsController({ take } as never, 's')
    const big = 'x'.repeat(300 * 1024)

    await controller.take(
      Readable.from([Buffer.from(big.slice(0, 200 * 1024)), Buffer.from(big.slice(200 * 1024))]) as never,
      basic('s'),
      response
    )

    expect(String(take.mock.calls[0]?.[0]).length).toBe(200 * 1024)
  })
})

describe('the log of the emails for the admins', () => {
  it('lists with the cursor as a time and an id, and answers with the next one the same way', async () => {
    const store = new MemoryEmailLog()
    let minute = 0
    const log = new EmailLog(
      store,
      { now: () => new Date(Date.UTC(2026, 11, 21, 10, minute++)) },
      () => `00000000-0000-4000-8000-${String(minute).padStart(12, '0')}`
    )
    for (let i = 0; i < 51; i += 1) await log.record(ann, 'run.failed', `m${String(i)}`)
    const controller = new EmailLogController(log)

    const first = await controller.search({})
    const rest = await controller.search({ after: first.next ?? undefined })

    expect(first.entries).toHaveLength(50)
    expect(typeof first.next?.at).toBe('string')
    expect(rest).toMatchObject({ entries: [{ template: 'run.failed' }], next: null })
    await expect(controller.search({ status: 'bounced' })).resolves.toEqual({ entries: [], next: null })
  })
})

describe('the consumer of the emails', () => {
  it('sends what the queue brings', async () => {
    const queue = new InMemoryJobQueue()
    const send = jest.fn<(job: unknown) => Promise<void>>(() => Promise.resolve())
    await new EmailConsumer(queue, { send } as never).onApplicationBootstrap()

    await queue.send(emailQueue, { userId: ann, template: NOTIFICATION_KIND.RunFailed, params: {} }, { id: 'email-1' })
    await queue.runPending()

    expect(send).toHaveBeenCalledWith({ userId: ann, template: 'run.failed', params: {} })
  })
})
