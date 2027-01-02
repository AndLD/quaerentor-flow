import { adminWatchQueue, alarmQueue } from '../../src/notifications/alarms.js'
import { notifyQueue } from '../../src/notifications/live.js'

describe('the queues of the alarms', () => {
  it('take a message of the chat and a look at the service, and nothing else', () => {
    expect(alarmQueue.parse({ text: 'x' })).toEqual({ text: 'x' })
    expect(adminWatchQueue.parse({ task: 'look' })).toEqual({ task: 'look' })
    expect(() => alarmQueue.parse({ text: '' })).toThrow('Too small')
    expect(alarmQueue.parse({ text: 'x', path: '/admin/support/incidents/abc-1' })).toEqual({
      text: 'x',
      path: '/admin/support/incidents/abc-1'
    })
    // A link leads into the admin area and nowhere else
    for (const path of ['https://evil.example', '/app/bots', '/admin/../x', '//admin']) {
      expect(() => alarmQueue.parse({ text: 'x', path })).toThrow('Invalid')
    }
    expect(() => adminWatchQueue.parse({ task: 'other' })).toThrow('Invalid')
  })
})

describe('the queue of the live pushes', () => {
  it('takes a notification of a user, and nothing else', () => {
    const job = {
      userId: '00000000-0000-4000-8000-0000000000a1',
      notification: {
        id: '00000000-0000-4000-8000-000000000001',
        kind: 'run.failed',
        params: {},
        at: '2026-12-20T10:00:00.000Z',
        readAt: null
      }
    }

    expect(notifyQueue.parse(job)).toEqual(job)
    expect(() => notifyQueue.parse({ userId: 'ann' })).toThrow('Invalid')
  })
})
