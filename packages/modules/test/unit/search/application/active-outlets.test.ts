import type { Logger } from '@quaerentor/kernel'
import { ActiveOutlets, type ActiveOutlet } from '../../../../src/search/application/active-outlets.js'
import { RussiaRule } from '../../../../src/search/domain/russia-rule.js'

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

describe('the outlets of a bot while it leaves out media from Russia (I-94)', () => {
  const library: ActiveOutlet[] = [
    { domain: 'found.example', feedUrl: 'https://found.example/rss' },
    { domain: 'lenta.ru', feedUrl: 'https://lenta.ru/rss' },
    { domain: 'eadaily.com', feedUrl: 'https://eadaily.com/rss' },
    { domain: 'rbc.ru', feedUrl: 'https://rbc.ru/rss', byHand: true },
    { domain: 'ukr.example', byHand: true }
  ]
  const outlets = (rule: RussiaRule): ActiveOutlets =>
    new ActiveOutlets({ activeOf: () => Promise.resolve(library) }, 'the-bot', [], log, rule)

  it('leave out those the runs found that belong to Russia, by ending and by list, and keep those the user chose', async () => {
    const left = outlets(new RussiaRule(true))

    expect(await left.domains([])).toEqual(['found.example', 'rbc.ru', 'ukr.example'])
    expect((await left.feeds([])).map(({ domain }) => domain)).toEqual(['found.example', 'rbc.ru'])
    expect(await left.chosenByHand()).toEqual(['rbc.ru', 'ukr.example'])
  })

  it('are all used while the option is off', async () => {
    expect(await outlets(RussiaRule.off()).domains([])).toEqual(library.map(({ domain }) => domain))
  })
})
