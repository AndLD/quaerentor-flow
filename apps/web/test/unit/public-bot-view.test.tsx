import type { PublicBot, PublicRun } from '@quaerentor/contracts'
import { fireEvent, screen, within } from '@testing-library/react'
import { PublicBotView } from '../../src/components/bots-library/public-bot-view'
import { renderIn } from './render'
import { publicBot } from './public-bot-fixture'

const line = { text: 'Header', style: 'bold' as const }
const BOT: PublicBot = {
  id: '00000000-0000-4000-8000-0000000000b1',
  name: 'Kyiv news',
  tags: ['news', 'kyiv'],
  description: 'Daily news of the city.',
  language: 'uk',
  image: '/api/files/bot-images/a.jpg',
  coverImage: null,
  coverColor: 'teal',
  publishedAt: '2026-12-20T00:00:00.000Z',
  lastRunAt: '2026-12-23T00:00:00.000Z',
  author: { name: 'Ann Smith', avatar: null },
  likes: 3,
  promoted: true,
  channels: [],
  settings: {
    ...publicBot().settings,
    gathers: 'News of Kyiv',
    topics: [
      {
        id: 'topic',
        name: 'Transport',
        icon: '🚌',
        note: 'Buses and the metro',
        parts: [{ id: 'metro', name: 'Metro' }],
        fixedItems: []
      }
    ],
    include: [
      { topicId: 'topic', words: ['metro'], queries: ['kyiv metro closed'] },
      { topicId: 'topic', partId: 'metro', words: ['station'], queries: [] }
    ],
    schedule: { times: ['07:00', '16:00'], timeZone: 'Europe/Kyiv' },
    templates: [
      {
        network: 'telegram',
        template: {
          header: line,
          topic: { text: 'Topic', style: 'plain' },
          topicPart: { text: 'Part', style: 'italic' },
          item: { text: 'Item', style: 'plain', emoji: '▪️' },
          footer: [{ text: 'Footer', style: 'plain' }],
          media: { kind: 'photo', url: 'https://media.example/a.jpg' }
        }
      }
    ],
    sources: [{ kind: 'feed', address: 'https://news.example/rss', name: 'News feed', found: false }]
  }
}
const RUNS: PublicRun[] = [
  {
    day: '2026-12-23T00:00:00.000Z',
    found: 12,
    taken: 4,
    post: ['<b>Prices</b> <a href="https://news.example/a">more</a>'],
    earlier: false
  },
  { day: '2026-12-22T00:00:00.000Z', found: 3, taken: 1, post: ['Second'], earlier: true }
]

describe('the public page of a bot (task 25.4)', () => {
  it('shows the name, the author, the tags, the counts, the days and the mark of a promoted bot', () => {
    renderIn('en', <PublicBotView bot={BOT} runs={RUNS} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Kyiv news' })).toBeInTheDocument()
    expect(screen.getByText('Promoted')).toBeInTheDocument()
    expect(screen.getByText('By Ann Smith')).toBeInTheDocument()
    expect(screen.getByText('3 likes')).toBeInTheDocument()
    expect(screen.getByText('Last run: 23 December 2026')).toBeInTheDocument()
    expect(screen.getByText('In the library since 20 December 2026')).toBeInTheDocument()
    expect(screen.getByText('Posts in Українська')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Tags' })).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText('Daily news of the city.')).toBeInTheDocument()
    expect(screen.getByTestId('public-bot-cover')).toHaveClass('bg-teal-600')
  })

  it('says nothing of an author for a bot published anonymously, and nothing of a promotion or a day that is not there', () => {
    renderIn(
      'en',
      <PublicBotView bot={{ ...BOT, author: null, promoted: false, lastRunAt: null, description: '' }} runs={[]} />
    )

    expect(screen.queryByText(/^By /)).not.toBeInTheDocument()
    expect(screen.queryByText('Promoted')).not.toBeInTheDocument()
    expect(screen.getByText('Has not run yet')).toBeInTheDocument()
    expect(screen.getByText('Its author wrote no description.')).toBeInTheDocument()
    expect(screen.getByText('No run has published a post yet.')).toBeInTheDocument()
  })

  it('lays the settings out to be read: the topics with their words and searches, the schedule, the layout of a post and the sources', () => {
    renderIn('en', <PublicBotView bot={BOT} runs={[]} />)
    const settings = screen.getByTestId('public-bot-settings')

    expect(within(settings).getByText('News of Kyiv')).toBeInTheDocument()
    expect(within(settings).getByText('Buses and the metro')).toBeInTheDocument()
    expect(within(settings).getByText('kyiv metro closed')).toBeInTheDocument()
    expect(within(settings).getByText('station')).toBeInTheDocument()
    expect(within(settings).getByText('Every day at 07:00, 16:00 (Europe/Kyiv)')).toBeInTheDocument()
    expect(within(settings).getByText('Footer', { selector: 'span' })).toBeInTheDocument()
    expect(within(settings).getByText('With a photo')).toBeInTheDocument()
    expect(within(settings).getByText('News feed')).toBeInTheDocument()
    expect(within(settings).getByText('Feed · https://news.example/rss')).toBeInTheDocument()
    expect(settings.querySelector('input, textarea, select, button')).toBeNull()
  })

  it('lists the runs folded, each opening to the post a channel got', () => {
    renderIn('en', <PublicBotView bot={BOT} runs={RUNS} />)
    const [first] = screen.getAllByTestId('public-bot-run')

    expect(first).not.toHaveAttribute('open')
    expect(
      within(first as HTMLElement).getByText('23 December 2026: found 12 items, 4 in the post')
    ).toBeInTheDocument()
    fireEvent.click(within(first as HTMLElement).getByText(/found 12 items/))
    expect(within(first as HTMLElement).getByText('Prices').tagName).toBe('B')
    expect(within(first as HTMLElement).getByRole('link', { name: 'more' })).toHaveAttribute(
      'href',
      'https://news.example/a'
    )
  })

  it('leaves the places of the like and the copy empty until they are given, and puts them in one row when they are', () => {
    const first = renderIn('en', <PublicBotView bot={BOT} runs={[]} />)
    expect(screen.queryByTestId('public-bot-actions')).not.toBeInTheDocument()
    first.unmount()

    renderIn('en', <PublicBotView bot={BOT} runs={[]} likeAction={<button type="button">Like</button>} />)
    expect(within(screen.getByTestId('public-bot-actions')).getByRole('button', { name: 'Like' })).toBeInTheDocument()
  })

  it('shows the initials where the picture cannot be read', () => {
    renderIn('en', <PublicBotView bot={BOT} runs={[]} />)

    fireEvent.error(screen.getByRole('img', { name: 'The picture of the bot Kyiv news' }))

    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it.each(['uk', 'ru'] as const)('is written in %s with the same parts', (locale) => {
    renderIn(locale, <PublicBotView bot={BOT} runs={RUNS} />)

    expect(screen.getByTestId('public-bot-settings')).toBeInTheDocument()
    expect(screen.getAllByTestId('public-bot-run')).toHaveLength(2)
    expect(screen.queryByText(/PublicBot\./)).not.toBeInTheDocument()
  })

  it.each(['slate', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'indigo', 'violet', 'pink'] as const)(
    'paints a cover of the colour %s, and a neutral one for none',
    (color) => {
      const view = renderIn('en', <PublicBotView bot={{ ...BOT, coverColor: color }} runs={[]} />)

      expect(screen.getByTestId('public-bot-cover').className).toMatch(/bg-\w+-\d+/)
      view.unmount()
    }
  )

  it('paints a neutral cover for a bot with none, and shows a cover image that can be read', () => {
    renderIn(
      'en',
      <PublicBotView bot={{ ...BOT, coverColor: null, coverImage: '/api/files/bot-images/c.jpg' }} runs={[]} />
    )

    expect(screen.getByTestId('public-bot-cover')).toHaveClass('bg-muted')
    expect(screen.getByTestId('public-bot-cover').querySelector('img')).toHaveAttribute(
      'src',
      '/api/files/bot-images/c.jpg'
    )
  })

  it('shows the author with a picture, and the initials where it cannot be read', () => {
    renderIn(
      'en',
      <PublicBotView bot={{ ...BOT, author: { name: 'Ann Smith', avatar: '/api/files/avatars/a.jpg' } }} runs={[]} />
    )
    const avatar = document.querySelector('img[src="/api/files/avatars/a.jpg"]')

    expect(avatar).toBeDefined()
    fireEvent.error(avatar as HTMLElement)
    expect(screen.getByText('AS')).toBeInTheDocument()
  })

  it('lays out every line a template may have, in its style, and the sources, the parts and the media', () => {
    const full: PublicBot = {
      ...BOT,
      settings: {
        ...BOT.settings,
        gathers: '',
        topics: [{ id: 'a', name: 'A', parts: [], fixedItems: [] }],
        include: [{ topicId: 'a', words: [], queries: [] }],
        templates: [
          {
            network: 'telegram',
            template: {
              header: { text: 'H', style: 'bold', upperCase: true },
              subheader: { text: 'Sub', style: 'italic' },
              summary: { text: 'Sum', style: 'underline' },
              topic: { text: 'T', style: 'spoiler' },
              topicNote: { text: 'N', style: 'plain' },
              topicPart: { text: 'P', style: 'plain' },
              item: { text: 'I', style: 'plain' },
              footer: [
                { text: 'F1', style: 'plain' },
                { text: '', style: 'plain' }
              ]
            }
          },
          {
            network: 'telegram',
            template: {
              header: { text: 'H2', style: 'plain' },
              topic: { text: 'T2', style: 'plain' },
              topicPart: { text: '', style: 'plain' },
              item: { text: 'I2', style: 'plain' },
              footer: [],
              media: { kind: 'video', url: 'https://media.example/v.mp4' }
            }
          }
        ],
        sources: []
      }
    }
    renderIn('en', <PublicBotView bot={full} runs={[]} />)

    expect(screen.getByText('H')).toHaveClass('font-bold', 'uppercase')
    expect(screen.getByText('Sub')).toHaveClass('italic')
    expect(screen.getByText('Sum')).toHaveClass('underline')
    expect(screen.getByText('T')).toHaveClass('bg-accent')
    expect(screen.getByText('With a video')).toBeInTheDocument()
    expect(screen.getByText('No source of the library of sources is shown.')).toBeInTheDocument()
    expect(screen.queryByText('What it gathers')).not.toBeInTheDocument()
  })

  it('shows the fallback at once when the browser failed the picture before the page woke up', () => {
    const complete = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'complete')
    const width = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'naturalWidth')
    Object.defineProperty(HTMLImageElement.prototype, 'complete', { configurable: true, get: () => true })
    Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => 0 })
    try {
      renderIn('en', <PublicBotView bot={BOT} runs={[]} />)

      expect(screen.queryByRole('img', { name: 'The picture of the bot Kyiv news' })).not.toBeInTheDocument()
    } finally {
      if (complete) Object.defineProperty(HTMLImageElement.prototype, 'complete', complete)
      if (width) Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', width)
    }
  })
})

describe('the whole configuration of a public bot (I-193)', () => {
  const request = {
    id: 'main',
    method: 'POST' as const,
    url: 'https://rates.example/v1/{date:yyyyMMdd}',
    query: { symbol: 'USD' },
    headers: { 'X-Key': '{secret:RATES_KEY}' },
    body: { currency: 'UAH' }
  }
  const FULL: PublicBot = {
    ...BOT,
    settings: {
      ...BOT.settings,
      topics: [
        {
          id: 'economy',
          name: 'Economy',
          itemLimit: 3,
          parts: [],
          fixedItems: [
            {
              kind: 'api',
              id: 'rates',
              position: 1,
              emoji: '💵',
              text: 'Dollar {USD}',
              subject: ['rate'],
              link: 'https://rates.example/page?date={date:yyyyMMdd}',
              label: 'Rates',
              timeoutMs: 10000,
              retries: 2,
              requests: [request],
              fields: [{ name: 'USD', type: 'number', path: '$.rate', request: 'main', decimalComma: false }]
            }
          ]
        }
      ],
      exclude: [{ group: 'Noise', words: ['concert', 'weather'] }],
      languageNotes: ['Keep proper names as they are.'],
      lookBackHours: 12,
      itemLimit: 20,
      retention: { enabled: true, days: 7 },
      secrets: [{ name: 'RATES_KEY', hosts: ['rates.example'] }],
      searchSources: {
        sources: [
          {
            id: 'rss',
            kind: 'rss',
            enabled: true,
            maxCandidates: 30,
            feeds: [{ domain: 'news.example', url: 'https://news.example/rss.xml' }]
          }
        ],
        blocked: ['bad.example'],
        leaveOutRussia: true,
        outlets: { minKeptRuns: 3, maxAdded: 10, findFeeds: true, addByItself: true, neverAdd: ['never.example'] }
      }
    }
  }

  it('shows the limits, and folds the exclusions, the notes, the requests, the secrets and the sources, closed', () => {
    renderIn('en', <PublicBotView bot={FULL} runs={[]} />)

    expect(screen.getByTestId('public-limits')).toHaveTextContent('12')
    expect(screen.getByTestId('public-limits')).toHaveTextContent('7')
    for (const id of [
      'public-exclusions',
      'public-notes',
      'public-fixed-items',
      'public-secrets',
      'public-search-sources',
      'public-template'
    ]) {
      const fold = screen.getByTestId(id)
      expect(fold.tagName).toBe('DETAILS')
      expect(fold).not.toHaveAttribute('open')
    }
    expect(screen.getByTestId('public-exclusions')).toHaveTextContent('concert')
    expect(screen.getByTestId('public-notes')).toHaveTextContent('Keep proper names as they are.')
  })

  it('shows a request as its author typed it, with the variable of the secret and never a value', () => {
    renderIn('en', <PublicBotView bot={FULL} runs={[]} />)

    const shown = screen.getByTestId('public-request')
    expect(shown).toHaveTextContent('POST · main')
    expect(shown).toHaveTextContent('https://rates.example/v1/{date:yyyyMMdd}')
    expect(shown).toHaveTextContent('symbol')
    expect(shown).toHaveTextContent('X-Key')
    expect(shown).toHaveTextContent('{secret:RATES_KEY}')
    expect(shown).toHaveTextContent('currency')
    expect(screen.getByTestId('public-secrets')).toHaveTextContent('RATES_KEY')
    expect(screen.getByTestId('public-secrets')).toHaveTextContent('rates.example')
  })

  it('makes an address that a user typed a link that search engines do not follow, and leaves one with a variable as text', () => {
    renderIn('en', <PublicBotView bot={FULL} runs={[]} />)

    const link = screen.getByRole('link', { name: 'https://news.example/rss.xml', hidden: true })
    expect(link).toHaveAttribute('rel', expect.stringContaining('nofollow'))
    expect(link).toHaveAttribute('rel', expect.stringContaining('ugc'))
    expect(screen.queryByRole('link', { name: /rates\.example\/v1/, hidden: true })).toBeNull()
    expect(screen.queryByRole('link', { name: /rates\.example\/page/, hidden: true })).toBeNull()
  })

  it('shows the feeds that its author did not mark private, and the way that its search is set', () => {
    renderIn('en', <PublicBotView bot={FULL} runs={[]} />)

    const search = screen.getByTestId('public-search-sources')
    expect(search).toHaveTextContent('news.example')
    expect(search).toHaveTextContent('bad.example')
    expect(search).toHaveTextContent('never.example')
  })

  it('shows each kind of fixed item and of source, with what is set and not what is not (I-193)', () => {
    const bot: PublicBot = {
      ...FULL,
      settings: {
        ...FULL.settings,
        secrets: [],
        topics: [
          {
            id: 'a',
            name: 'A',
            parts: [],
            fixedItems: [
              {
                kind: 'api',
                id: 'plain',
                weekdays: ['mon', 'fri'],
                position: 2,
                text: 'Rate {R}',
                subject: ['rate'],
                link: 'https://rates.example/page',
                label: 'Plain',
                timeoutMs: 1000,
                retries: 0,
                requests: [{ id: 'one', method: 'GET', url: 'https://rates.example/a', query: {}, headers: {} }],
                fields: [{ name: 'R', type: 'text', selector: '.rate', request: 'one' }]
              },
              {
                kind: 'search',
                id: 'found',
                position: 1,
                text: '{Q}',
                subject: ['q'],
                query: 'a search',
                description: 'What it looks for',
                sources: [],
                lookBackHours: 24,
                fields: [{ name: 'Q', type: 'text', description: 'the thing' }]
              },
              {
                kind: 'search',
                id: 'found-in',
                position: 3,
                emoji: '🔎',
                text: '{Q}',
                subject: ['q'],
                query: 'another search',
                description: 'In two sources',
                sources: ['rss', 'tavily'],
                lookBackHours: 12,
                fields: [{ name: 'Q', type: 'number', description: 'a number', decimalComma: false }]
              }
            ]
          }
        ],
        searchSources: {
          sources: [
            {
              id: 'tavily',
              kind: 'tavily',
              enabled: true,
              maxCandidates: 20,
              searchesPerRun: 4,
              domains: ['a.example'],
              language: { code: 'uk', strict: true }
            },
            {
              id: 'tavily-2',
              kind: 'tavily',
              enabled: false,
              maxCandidates: 20,
              searchesPerRun: 4,
              domains: [],
              language: { code: 'en', strict: false }
            },
            { id: 'tavily-3', kind: 'tavily', enabled: false, maxCandidates: 5, searchesPerRun: 1, domains: [] },
            {
              id: 'google',
              kind: 'google-news-rss',
              enabled: true,
              maxCandidates: 10,
              searchesPerRun: 2,
              edition: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' },
              url: 'https://news.google.com/rss/search',
              requestSpacingMs: 2000
            },
            {
              id: 'bing-news',
              kind: 'bing-news-rss',
              enabled: false,
              maxCandidates: 10,
              searchesPerRun: 2,
              market: 'uk-UA',
              url: 'https://www.bing.com/news/search'
            },
            { id: 'rss', kind: 'rss', enabled: false, maxCandidates: 30, feeds: [] }
          ],
          blocked: [],
          leaveOutRussia: false,
          outlets: { minKeptRuns: 3, maxAdded: 0, findFeeds: true, addByItself: true, neverAdd: [] }
        }
      }
    }

    renderIn('en', <PublicBotView bot={bot} runs={[]} />)

    expect(screen.getAllByTestId('public-fixed-item')).toHaveLength(3)
    const items = screen.getByTestId('public-fixed-items')
    expect(items).toHaveTextContent('Plain')
    expect(items).toHaveTextContent('On Monday and Friday')
    expect(items).toHaveTextContent('.rate')
    expect(items).toHaveTextContent('Searches in: rss, tavily')
    expect(items).toHaveTextContent('🔎')
    expect(screen.queryByTestId('public-secrets')).toBeNull()
    expect(screen.getAllByTestId('public-search-source')).toHaveLength(6)
    const search = screen.getByTestId('public-search-sources')
    expect(search).toHaveTextContent('Only sites: a.example')
    expect(search).toHaveTextContent('Only the language uk')
    expect(search).toHaveTextContent('Language: en')
    expect(search).toHaveTextContent('uk · UA · UA:uk')
    expect(search).toHaveTextContent('https://news.google.com/rss/search')
    expect(search).toHaveTextContent('Bing News · off')
    expect(search).toHaveTextContent('Market: uk-UA')
    expect(search).toHaveTextContent('https://www.bing.com/news/search')
    expect(search).not.toHaveTextContent('Blocked sites')
    expect(search).not.toHaveTextContent('Leaves out the media of Russia')
  })

  it('shows the instruction and the spare line of a footer that the model writes, so that the author reads what is public (I-193)', () => {
    const bot: PublicBot = {
      ...BOT,
      settings: {
        ...BOT.settings,
        templates: [
          {
            network: 'telegram',
            template: {
              header: { text: 'H', style: 'plain' },
              topic: { text: 'T', style: 'plain' },
              topicPart: { text: 'P', style: 'plain' },
              item: { text: 'I', style: 'plain' },
              footer: [{ text: '{generated}', style: 'plain', prompt: 'Write a joke', fallback: 'Have a day' }]
            }
          }
        ]
      }
    }

    renderIn('en', <PublicBotView bot={bot} runs={[]} />)

    expect(screen.getByTestId('public-template')).toHaveTextContent('Write a joke')
    expect(screen.getByTestId('public-template')).toHaveTextContent('Have a day')
  })

  it('shows no fold of fixed items, exclusions or notes for a bot that has none', () => {
    renderIn('en', <PublicBotView bot={BOT} runs={[]} />)

    for (const id of ['public-fixed-items', 'public-exclusions', 'public-notes', 'public-secrets']) {
      expect(screen.queryByTestId(id)).toBeNull()
    }
  })

  describe('the sources stand inside the fold "Where it searches" (I-217)', () => {
    const sourcesOf = (count: number): PublicBot['settings']['sources'] =>
      Array.from({ length: count }, (_, n) => ({
        kind: 'feed' as const,
        address: `https://news.example/${String(n + 1)}/rss`,
        name: `Source ${String(n + 1)}`,
        found: false
      }))
    const withSources = (count: number): PublicBot => ({
      ...BOT,
      settings: { ...BOT.settings, sources: sourcesOf(count) }
    })

    it.each([0, 3, 7])('has the heading and the list in the fold and nowhere else, for %i sources', (count) => {
      renderIn('en', <PublicBotView bot={withSources(count)} runs={[]} />)

      const fold = screen.getByTestId('public-search-sources')
      expect(fold).not.toHaveAttribute('open')
      const headings = screen.getAllByRole('heading', { name: 'Sources', hidden: true })
      expect(headings).toHaveLength(1)
      expect(fold).toContainElement(headings[0] as HTMLElement)
      expect(headings[0]?.tagName).toBe('H3')
      expect(within(fold).queryAllByText(/^Source \d$/)).toHaveLength(count)
      expect(screen.queryAllByText(/^Source \d$/)).toHaveLength(count)
      if (count === 0) {
        expect(within(fold).getByText('No source of the library of sources is shown.')).toBeInTheDocument()
      } else {
        expect(within(fold).getByTestId('public-sources')).toBeInTheDocument()
      }
    })

    it('puts the list last in the fold, after what tunes the search', () => {
      renderIn('en', <PublicBotView bot={withSources(4)} runs={[]} />)

      const body = screen.getByTestId('public-search-sources').lastElementChild as HTMLElement
      expect(body.lastElementChild).toContainElement(screen.getByTestId('public-sources'))
    })

    it('leaves the inner fold as it was when the outer one is opened and closed', () => {
      renderIn('en', <PublicBotView bot={withSources(5)} runs={[]} />)

      const outer = screen.getByTestId('public-search-sources')
      const inner = screen.getByTestId('public-sources-more')
      fireEvent.click(within(outer).getByText('Where it searches'))
      fireEvent.click(within(inner).getByText('+ 2 more sources'))
      expect(inner).toHaveAttribute('open')
      outer.removeAttribute('open')
      outer.setAttribute('open', '')
      expect(inner).toHaveAttribute('open')
    })
  })

  describe('the sources, folded after the third (I-215)', () => {
    const sourcesOf = (count: number): PublicBot['settings']['sources'] =>
      Array.from({ length: count }, (_, n) => ({
        kind: 'feed' as const,
        address: `https://news.example/${String(n + 1)}/rss`,
        name: `Source ${String(n + 1)}`,
        found: false
      }))
    const withSources = (count: number): PublicBot => ({
      ...BOT,
      settings: { ...BOT.settings, sources: sourcesOf(count) }
    })

    it.each([0, 1, 3])('shows %i sources with nothing to press', (count) => {
      renderIn('en', <PublicBotView bot={withSources(count)} runs={[]} />)

      expect(screen.queryByTestId('public-sources-more')).not.toBeInTheDocument()
      expect(screen.queryByText(/^\+ \d/)).not.toBeInTheDocument()
      expect(screen.queryAllByText(/^Source \d$/)).toHaveLength(count)
    })

    it('shows the first three and the rest behind the underlined "+ 1 more source" for four sources', () => {
      renderIn('en', <PublicBotView bot={withSources(4)} runs={[]} />)

      const more = screen.getByTestId('public-sources-more')
      expect(more.tagName).toBe('DETAILS')
      expect(more).not.toHaveAttribute('open')
      const toggle = within(more).getByText('+ 1 more source')
      expect(toggle.closest('summary')).toHaveClass('underline', 'cursor-pointer')
      // The hidden one is in the page, for a search engine and a browser with no script
      expect(within(more).getByText('Source 4')).toBeInTheDocument()
      expect(within(screen.getByTestId('public-sources')).getAllByText(/^Source \d$/)).toHaveLength(4)
      expect(within(more).queryByText('Source 3')).not.toBeInTheDocument()
    })

    it('counts the hidden ones in words, and offers "Show fewer" in its place once opened', () => {
      renderIn('en', <PublicBotView bot={withSources(12)} runs={[]} />)

      const more = screen.getByTestId('public-sources-more')
      const summary = within(more).getByText('+ 9 more sources').closest('summary')
      expect(within(more).getAllByText(/^Source \d+$/)).toHaveLength(9)
      expect(within(summary as HTMLElement).getByText('Show fewer')).toBeInTheDocument()
      // The press is the browser's own: the same text, below the list, closes it
      fireEvent.click(summary as HTMLElement)
      expect(more).toHaveAttribute('open')
    })

    it.each([
      ['uk', 4, '+ ще 1 джерело'],
      ['uk', 6, '+ ще 3 джерела'],
      ['uk', 12, '+ ще 9 джерел'],
      ['ru', 4, '+ ещё 1 источник'],
      ['ru', 6, '+ ещё 3 источника'],
      ['ru', 12, '+ ещё 9 источников'],
      ['ru', 24, '+ ещё 21 источник']
    ] as const)('says it in the plural forms of %s: %i sources, %s', (locale, count, text) => {
      renderIn(locale, <PublicBotView bot={withSources(count)} runs={[]} />)

      expect(within(screen.getByTestId('public-sources-more')).getByText(text)).toBeInTheDocument()
    })
  })
})

describe('the days of a fixed item and the footer of a post, in the language of the page (I-221)', () => {
  const item = (
    weekdays: readonly ('mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun')[]
  ): PublicBot['settings']['topics'][number]['fixedItems'][number] => ({
    kind: 'search',
    id: 'found',
    weekdays: [...weekdays],
    position: 1,
    text: '{Q}',
    subject: ['q'],
    query: 'a search',
    description: 'What it looks for',
    sources: [],
    lookBackHours: 24,
    fields: [{ name: 'Q', type: 'date', format: 'dd.MM.yyyy', description: 'the day' }]
  })
  const withDays = (weekdays: Parameters<typeof item>[0]): PublicBot => {
    const bot = publicBot()
    return {
      ...bot,
      settings: {
        ...bot.settings,
        topics: [{ id: 'topic', name: 'Topic', parts: [], fixedItems: [item(weekdays)] }]
      }
    }
  }
  const footerOf = (footer: PublicBot['settings']['templates'][number]['template']['footer']): PublicBot => {
    const bot = publicBot()
    return {
      ...bot,
      settings: {
        ...bot.settings,
        templates: [
          {
            network: 'telegram',
            template: {
              header: { text: 'H', style: 'plain' },
              topic: { text: 'T', style: 'plain' },
              topicPart: { text: 'P', style: 'plain' },
              item: { text: 'I', style: 'plain' },
              footer
            }
          }
        ]
      }
    }
  }

  it.each([
    ['en', 'On Monday, Wednesday, and Friday'],
    ['uk', 'У дні: понеділок, середа і пʼятниця'],
    ['ru', 'В дни: понедельник, среда и пятница'],
    ['fr', 'Le lundi, mercredi et vendredi'],
    ['de', 'Am Montag, Mittwoch und Freitag'],
    ['pl', 'W dni: poniedziałek, środa i piątek']
  ] as const)('names the days of an item in the order of the week, in %s', (locale, text) => {
    renderIn(locale, <PublicBotView bot={withDays(['fri', 'mon', 'wed'])} runs={[]} />)

    const items = screen.getByTestId('public-fixed-items')
    expect(items).toHaveTextContent(text)
    expect(items).not.toHaveTextContent(/\b(mon|tue|wed|thu|fri|sat|sun)\b/)
  })

  it('names one day as a list of one', () => {
    renderIn('uk', <PublicBotView bot={withDays(['sun'])} runs={[]} />)

    expect(screen.getByTestId('public-fixed-items')).toHaveTextContent('У дні: неділя')
  })

  it.each(['en', 'uk', 'ru', 'fr', 'de', 'pl'] as const)(
    'names the type of a field in the words of %s, not as stored',
    (locale) => {
      renderIn(locale, <PublicBotView bot={withDays(['mon'])} runs={[]} />)

      expect(screen.getByTestId('public-fixed-items')).not.toHaveTextContent(/ · date\b/)
    }
  )

  it('names the type of a field in the page language', () => {
    renderIn('uk', <PublicBotView bot={withDays(['mon'])} runs={[]} />)

    expect(screen.getByTestId('public-fixed-items')).toHaveTextContent('Q · Дата')
  })

  it.each([
    ['one line', [{ text: 'Bye', style: 'plain' as const }]],
    [
      'two lines',
      [
        { text: 'Bye', style: 'plain' as const },
        { text: '#digest', style: 'bold' as const }
      ]
    ],
    [
      'a generated line beside a plain one',
      [
        { text: '{generated}', style: 'plain' as const, prompt: 'Write a joke', fallback: 'Have a day' },
        { text: '#digest', style: 'plain' as const }
      ]
    ]
  ])('has one heading "Footer" for %s', (_, footer) => {
    renderIn('en', <PublicBotView bot={footerOf(footer)} runs={[]} />)

    const block = screen.getByTestId('public-footer')
    expect(screen.getAllByText('Footer')).toHaveLength(1)
    expect(block.querySelectorAll('dt')).toHaveLength(1)
    expect(block.querySelectorAll('dd')).toHaveLength(footer.length)
  })

  it('keeps the lines of a footer in their order, each with its style, and the request under the line it belongs to', () => {
    renderIn(
      'en',
      <PublicBotView
        bot={footerOf([
          { text: '{generated}', style: 'italic', prompt: 'Write a joke', fallback: 'Have a day' },
          { text: '#digest', style: 'bold' }
        ])}
        runs={[]}
      />
    )

    const [first, second] = Array.from(screen.getByTestId('public-footer').querySelectorAll('dd'))
    expect(first).toHaveTextContent('{generated}')
    expect(first).toHaveTextContent('Write a joke')
    expect(first).toHaveTextContent('Have a day')
    expect(first?.querySelector('.italic')).not.toBeNull()
    expect(second).toHaveTextContent('#digest')
    expect(second).not.toHaveTextContent('Write a joke')
    expect(second?.querySelector('.font-bold')).not.toBeNull()
  })

  it('shows no heading for a footer with no line', () => {
    renderIn('en', <PublicBotView bot={footerOf([{ text: '', style: 'plain' }])} runs={[]} />)

    expect(screen.queryByTestId('public-footer')).toBeNull()
  })
})
