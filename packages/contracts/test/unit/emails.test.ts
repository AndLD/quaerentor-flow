import { EMAIL_RETRY, emailQueue, emailSendOptions } from '../../src/notifications/emails.js'

describe('the queue of the emails', () => {
  const userId = '00000000-0000-4000-8000-0000000000a1'

  it('takes the id of a user, a kind or the approval, and what the event names; no address and no text', () => {
    expect(emailQueue.parse({ userId, template: 'run.failed', params: { botName: 'News' } })).toEqual({
      userId,
      template: 'run.failed',
      params: { botName: 'News' }
    })
    expect(emailQueue.parse({ userId, template: 'approval' })).toEqual({ userId, template: 'approval', params: {} })
  })

  it('takes the box of the sending that made the job, and nothing but a flag', () => {
    expect(emailQueue.parse({ userId, template: 'service.notice', byEmail: true })).toMatchObject({ byEmail: true })
    expect(emailQueue.parse({ userId, template: 'service.notice' })).not.toHaveProperty('byEmail')
    expect(() => emailQueue.parse({ userId, template: 'service.notice', byEmail: 'yes' })).toThrow('Invalid')
  })

  it('refuses a user that is not an id and a template that is neither', () => {
    expect(() => emailQueue.parse({ userId: 'ann@example.com', template: 'run.failed' })).toThrow('Invalid')
    expect(() => emailQueue.parse({ userId, template: 'anything' })).toThrow('Invalid')
  })

  it('gives every email the same tries, several over about an hour with the wait doubling', () => {
    const waits = Array.from({ length: EMAIL_RETRY.attempts - 1 }, (_, made) => EMAIL_RETRY.backoffMs * 2 ** made)

    expect(EMAIL_RETRY.attempts).toBeGreaterThanOrEqual(5)
    expect(waits.reduce((sum, wait) => sum + wait, 0)).toBeGreaterThanOrEqual(50 * 60_000)
    expect(waits.reduce((sum, wait) => sum + wait, 0)).toBeLessThanOrEqual(75 * 60_000)
    expect(emailSendOptions('email-a:b')).toEqual({ id: 'email-a-b', retry: EMAIL_RETRY })
  })
})
