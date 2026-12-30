import { newBotOf } from '../../src/lib/bots/new-bot'

describe('the bot that the making of a bot sends', () => {
  it('takes new sources by itself, as every bot does at first (28.8), and blocks nothing unless asked', () => {
    const { configuration } = newBotOf({ name: 'News', topic: 'Energy' })

    expect(configuration.sources.outlets).toEqual({
      minKeptRuns: 3,
      maxAdded: 30,
      findFeeds: true,
      addByItself: true,
      neverAdd: []
    })
    expect(configuration.sources.blocked).toEqual([])
    expect(configuration.sources.leaveOutRussia).toBe(false)
  })

  it('keeps the sites that are blocked and the media of Russia left out', () => {
    const { configuration } = newBotOf(
      { name: 'News', topic: 'Energy' },
      { leaveOutRussia: true, blocked: ['spam.example'] }
    )

    expect(configuration.sources.blocked).toEqual(['spam.example'])
    expect(configuration.sources.leaveOutRussia).toBe(true)
  })
})
