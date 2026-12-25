import { LANDING_BOTS, LIBRARY_ORDER, LIBRARY_PAGE_SIZE, type LibrarySearch } from '@quaerentor/contracts'
import { LibraryList, beginningOf } from '../../../src/bots-library/application/library-list.js'
import type { LibraryCount } from '../../../src/bots-library/application/bots-library-store.js'
import type {
  LibraryListStore,
  ListedBot,
  StoredCard
} from '../../../src/bots-library/application/library-list-store.js'
import { liveContentOf } from '../../../src/bots-library/application/snapshot-content.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { viewOf } from '../../support/sources-view.js'

const day = (date: number): Date => new Date(Date.UTC(2026, 11, date, 10))
const SEARCH: LibrarySearch = { text: '', tags: [], order: LIBRARY_ORDER.Newest, page: 1 }

interface Fake {
  readonly bot: ListedBot
  readonly name: string
  readonly settings?: unknown
  readonly likes?: number
  readonly lastRun?: Date
  /** Its place on the landing page, none when it is not marked. */
  readonly landing?: number
}
const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const fake = (n: number, rest: Partial<Fake['bot']> & Partial<Omit<Fake, 'bot'>> = {}): Fake => ({
  name: rest.name ?? `Bot ${String(n)}`,
  ...(rest.settings !== undefined && { settings: rest.settings }),
  ...(rest.likes !== undefined && { likes: rest.likes }),
  ...(rest.lastRun !== undefined && { lastRun: rest.lastRun }),
  ...(rest.landing !== undefined && { landing: rest.landing }),
  bot: {
    id: id(n),
    promotedOrder: rest.promotedOrder ?? null,
    publishedAt: rest.publishedAt ?? day(n),
    tagKeys: rest.tagKeys ?? [],
    language: rest.language === undefined ? 'uk' : rest.language
  }
})

function listOf(bots: readonly Fake[]): LibraryList {
  const store: LibraryListStore = {
    matching: () => Promise.resolve(bots.map(({ bot }) => bot)),
    marked: (limit) =>
      Promise.resolve(
        bots
          .filter(({ landing }) => landing !== undefined)
          .sort(
            (a, b) => (a.landing ?? 0) - (b.landing ?? 0) || b.bot.publishedAt.getTime() - a.bot.publishedAt.getTime()
          )
          .slice(0, limit)
          .map(({ bot }) => bot.id)
      ),
    cards: (ids) =>
      Promise.resolve(
        bots
          .filter(({ bot }) => ids.includes(bot.id))
          .map(({ bot, name, settings }): StoredCard => ({
            id: bot.id,
            // A snapshot whose settings cannot be read has no content
            content:
              settings !== undefined
                ? null
                : liveContentOf({
                    name,
                    configuration: { ...ownerConfiguration, language: bot.language ?? 'uk' },
                    description: 'A description',
                    imageKey: null,
                    coverImageKey: 'bot-images/c.jpg',
                    coverColor: null,
                    sources: viewOf()
                  }),
            promoted: bot.promotedOrder !== null
          }))
      ),
    lastRuns: (ids) =>
      Promise.resolve(
        new Map(
          bots.flatMap(({ bot, lastRun }) => (lastRun !== undefined && ids.includes(bot.id) ? [[bot.id, lastRun]] : []))
        )
      )
  }
  const counts = {
    of: (ids: readonly string[]) =>
      Promise.resolve(
        new Map<string, LibraryCount>(
          ids.map((known) => [
            known,
            { likes: bots.find(({ bot }) => bot.id === known)?.likes ?? 0, copies: 0, copiers: 0 }
          ])
        )
      )
  }
  return new LibraryList(store, counts)
}

const names = async (list: LibraryList, search: Partial<LibrarySearch> = {}): Promise<string[]> =>
  (await list.search({ ...SEARCH, ...search })).cards.map(({ name }) => name)

describe('the beginning of a description (task 25.3)', () => {
  it('keeps a short text whole, with its spaces made one', () => {
    expect(beginningOf('  Rain   and\nsun  ')).toBe('Rain and sun')
  })

  it('cuts a long text at a word and marks it, without a comma or a stop before the mark', () => {
    const text = `${'word '.repeat(10)}, and ${'more '.repeat(30)}`

    const cut = beginningOf(text, 55)

    expect(cut).toBe('word word word word word word word word word word…')
    expect(cut.length).toBeLessThanOrEqual(56)
  })

  it('cuts a text that is one long word where it stands', () => {
    expect(beginningOf('x'.repeat(300), 20)).toBe(`${'x'.repeat(20)}…`)
  })
})

describe('the list of the bots library, over a store of its own (task 25.3)', () => {
  it('puts the promoted bots first by their order, then the others by the order chosen, the newest first among equals', async () => {
    const list = listOf([
      fake(1, { likes: 5 }),
      fake(2, { promotedOrder: 2, likes: 0 }),
      fake(3, { likes: 5 }),
      fake(4, { promotedOrder: 1 }),
      fake(5, { likes: 9 }),
      // A bot published at the same moment as another comes in the order of its id
      fake(6, { likes: 9, publishedAt: day(5) })
    ])

    expect(await names(list, { order: LIBRARY_ORDER.Likes })).toEqual([
      'Bot 4',
      'Bot 2',
      'Bot 5',
      'Bot 6',
      'Bot 3',
      'Bot 1'
    ])
    expect(await names(list, { order: LIBRARY_ORDER.Newest })).toEqual([
      'Bot 4',
      'Bot 2',
      'Bot 5',
      'Bot 6',
      'Bot 3',
      'Bot 1'
    ])
  })

  it('orders by the day of the last run, the bots that never ran last', async () => {
    const list = listOf([fake(1), fake(2, { lastRun: day(3) }), fake(3, { lastRun: day(8) })])

    const { cards } = await list.search({ ...SEARCH, order: LIBRARY_ORDER.LastRun })

    expect(cards.map(({ name, lastRunDay }) => [name, lastRunDay])).toEqual([
      ['Bot 3', '2026-12-08'],
      ['Bot 2', '2026-12-03'],
      ['Bot 1', null]
    ])
  })

  it('leaves out a bot whose settings cannot be read, and keeps the rest of the page', async () => {
    const list = listOf([fake(1), fake(2, { settings: { not: 'a configuration' } }), fake(3)])

    const page = await list.search(SEARCH)

    expect(page.cards.map(({ name }) => name)).toEqual(['Bot 3', 'Bot 1'])
    expect(page.total).toBe(3)
  })

  it('names the tags that the bots of the language have, as they were typed, and counts the languages without one', async () => {
    const list = listOf([
      fake(1, { tagKeys: ['news', 'https://t.me/own?x=1'], language: 'uk' }),
      fake(2, { tagKeys: ['news'], language: 'en' }),
      fake(3, { tagKeys: [], language: null })
    ])

    const all = await list.search(SEARCH)
    expect(all.tags).toEqual([
      { tag: 'news', count: 2 },
      { tag: 'https://t.me/own?x=1', count: 1 }
    ])
    expect(all.languages).toEqual([
      { language: 'en', count: 1 },
      { language: 'uk', count: 1 }
    ])
    expect((await list.search({ ...SEARCH, language: 'en' })).tags).toEqual([{ tag: 'news', count: 1 }])
    // A bot with no known language is not in a language
    expect(await names(list, { language: 'uk' })).toEqual(['Bot 1'])
  })

  it('reads the tags asked in any case', async () => {
    const list = listOf([fake(1, { tagKeys: ['news'] }), fake(2, { tagKeys: [] })])

    expect(await names(list, { tags: ['NEWS'] })).toEqual(['Bot 1'])
  })

  it('gives the page asked and the last one when it is past the end', async () => {
    const list = listOf(Array.from({ length: LIBRARY_PAGE_SIZE + 1 }, (_, number) => fake(number + 1)))

    const second = await list.search({ ...SEARCH, page: 2 })
    const past = await list.search({ ...SEARCH, page: 7 })

    expect([second.page, second.cards.length, second.total]).toEqual([2, 1, LIBRARY_PAGE_SIZE + 1])
    expect(past.page).toBe(2)
  })

  it('shows the cover and the language of a card, and the promoted mark', async () => {
    const [card] = (await listOf([fake(1, { promotedOrder: 1, language: 'en' })]).search(SEARCH)).cards

    expect(card).toMatchObject({
      language: 'en',
      coverImage: '/api/files/bot-images/c.jpg',
      promoted: true,
      description: 'A description'
    })
  })

  it('has no card for a page of none, and asks no store', async () => {
    expect(await listOf([]).search(SEARCH)).toMatchObject({ cards: [], total: 0, page: 1 })
  })
})

describe('the bots of the landing page (task 25.8)', () => {
  const landing = async (bots: readonly Fake[]): Promise<string[]> =>
    (await listOf(bots).landing()).cards.map(({ name }) => name)

  it('lists the marked bots by their places, the newest first among equals, and no other', async () => {
    const bots = [fake(1), fake(2, { landing: 3 }), fake(3, { landing: 1 }), fake(4, { landing: 3 }), fake(5)]

    expect(await landing(bots)).toEqual(['Bot 3', 'Bot 4', 'Bot 2'])
  })

  it('shows none when none is marked', async () => {
    expect(await landing([fake(1), fake(2)])).toEqual([])
    expect(await landing([])).toEqual([])
  })

  it('shows at most the number of the landing page, the lowest places', async () => {
    const bots = Array.from({ length: LANDING_BOTS + 3 }, (_, number) => fake(number + 1, { landing: number + 1 }))

    const names = await landing(bots)

    expect(names).toHaveLength(LANDING_BOTS)
    expect(names[0]).toBe('Bot 1')
  })

  it('leaves out a bot whose settings cannot be read, and keeps the others', async () => {
    const bots = [fake(1, { landing: 1, settings: { broken: true } }), fake(2, { landing: 2 })]

    expect(await landing(bots)).toEqual(['Bot 2'])
  })

  it('makes the card as the list does', async () => {
    const [card] = (await listOf([fake(1, { landing: 1, likes: 4, promotedOrder: 2 })]).landing()).cards

    expect(card).toMatchObject({ name: 'Bot 1', likes: 4, promoted: true, language: 'uk' })
  })
})
