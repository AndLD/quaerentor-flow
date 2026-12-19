import { adminWatchQueue, alarmQueue } from '../../src/notifications/alarms.js'

describe('the queues of the alarms', () => {
  it('take a message of the chat and a look at the service, and nothing else', () => {
    expect(alarmQueue.parse({ text: 'x' })).toEqual({ text: 'x' })
    expect(adminWatchQueue.parse({ task: 'look' })).toEqual({ task: 'look' })
    expect(() => alarmQueue.parse({ text: '' })).toThrow('Too small')
    expect(() => adminWatchQueue.parse({ task: 'other' })).toThrow('Invalid')
  })
})
