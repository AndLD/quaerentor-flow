import { NO_READERS } from '../../src/index.js'

describe('the feed of a process that serves no reader', () => {
  it('has no reader for any bot', async () => {
    expect(await NO_READERS.audienceOf('bot', 'owner')).toEqual({ readers: [] })
  })
})
