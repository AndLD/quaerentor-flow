import { emailQueue } from '../../src/notifications/emails.js'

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

  it('refuses a user that is not an id and a template that is neither', () => {
    expect(() => emailQueue.parse({ userId: 'ann@example.com', template: 'run.failed' })).toThrow('Invalid')
    expect(() => emailQueue.parse({ userId, template: 'anything' })).toThrow('Invalid')
  })
})
