import type { Logger } from '@quaerentor/kernel'
import { ActiveOutlets, type ActiveOutlet } from '../../../../src/search/application/active-outlets.js'

const warnings: string[] = []
const log: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: (_fields, message) => {
    warnings.push(message)
  },
  error: () => undefined
}
const of = (outlets: ActiveOutlet[] | Error, blocked: string[] = []): ActiveOutlets =>
  new ActiveOutlets(
    { activeOf: () => (outlets instanceof Error ? Promise.reject(outlets) : Promise.resolve(outlets)) },
    'the-bot',
    blocked,
    log
  )

describe('the outlets of a bot in a run', () => {
  it("come after the bot's own domains and feeds, each once, without those it blocks", async () => {
    const outlets = of(
      [
        { domain: 'own.example', feedUrl: 'https://own.example/found.xml' },
        { domain: 'found.example', feedUrl: 'https://found.example/rss' },
        { domain: 'silent.example' },
        { domain: 'blocked.example', feedUrl: 'https://blocked.example/rss' }
      ],
      ['blocked.example']
    )

    expect(await outlets.domains(['own.example'])).toEqual(['own.example', 'found.example', 'silent.example'])
    expect(await outlets.feeds([{ domain: 'www.own.example', url: 'https://own.example/rss' }])).toEqual([
      { domain: 'www.own.example', url: 'https://own.example/rss' },
      { domain: 'found.example', url: 'https://found.example/rss' }
    ])
  })

  it("are none when the library cannot be read, and the run uses the bot's own", async () => {
    const outlets = of(new Error('the store is down'))

    expect(await outlets.domains(['own.example'])).toEqual(['own.example'])
    expect(await outlets.feeds([])).toEqual([])
    expect(warnings).toHaveLength(2)
  })
})
