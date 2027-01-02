import { botIdeaQueue } from '../../src/bots/bot-idea.js'
import { queuesOfService } from '../../src/queues.js'
import { setupReminderQueue, testPostQueue, testWaitQueue } from '../../src/test-mode/test-mode.js'

describe('the queues of the service', () => {
  it('holds the queues of each runner group, then those every runner or the API consumes', () => {
    expect(queuesOfService(['default', 'web']).map(({ name }) => name)).toEqual([
      'default.runs',
      'default.search',
      'default.writing',
      'default.publishing',
      'default.test-posts',
      'web.runs',
      'web.search',
      'web.writing',
      'web.publishing',
      'web.test-posts',
      'maintenance',
      'library',
      'account-erasure',
      'alarms',
      'admin-watch',
      'service-watch',
      'test-waits',
      'setup-reminders',
      'bot-ideas',
      'notify',
      'emails',
      'bot-invitation-emails',
      'chat-notices',
      'billing',
      'support'
    ])
  })

  it('reads a test post job by its run alone', () => {
    const runId = '00000000-0000-4000-8000-000000000001'

    expect(testPostQueue().name).toBe('default.test-posts')
    expect(testPostQueue('web').parse({ runId })).toEqual({ runId })
    expect(() => testPostQueue().parse({})).toThrow()
    expect(testWaitQueue.parse({ task: 'look' })).toEqual({ task: 'look' })
    expect(setupReminderQueue.parse({ task: 'look' })).toEqual({ task: 'look' })
    expect(() => setupReminderQueue.parse({ task: 'other' })).toThrow()
    expect(botIdeaQueue.parse({ ideaId: runId })).toEqual({ ideaId: runId })
    expect(botIdeaQueue.parse({ task: 'prune' })).toEqual({ task: 'prune' })
  })
})
