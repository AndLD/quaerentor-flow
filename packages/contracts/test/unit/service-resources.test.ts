import { serviceWatchQueue } from '../../src/index.js'

describe('the queue of the watch over the service’s keys and bot', () => {
  it('takes a look, and refuses anything else', () => {
    expect(serviceWatchQueue.parse({ task: 'look' })).toEqual({ task: 'look' })
    expect(() => serviceWatchQueue.parse({ task: 'other' })).toThrow()
  })
})
