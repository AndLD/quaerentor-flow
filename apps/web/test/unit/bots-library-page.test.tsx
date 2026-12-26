import type { LibraryPage as LibraryAnswer, PublicBotCard } from '@quaerentor/contracts'
import { screen, within } from '@testing-library/react'
import { LibraryPage } from '../../src/components/bots-library/library-page'
import { LibraryBusyError, busyOf } from '../../src/lib/bots-library/library-busy'
import { libraryMetadata, LibraryRoute } from '../../src/components/bots-library/library-route'
import type { LikeViewer } from '../../src/lib/bots-library/thumb'
import { libraryStateOf } from '../../src/lib/bots-library/library-query'
import { messages } from '../../src/i18n/messages'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRead = jest.fn<Promise<LibraryAnswer>, [unknown]>()

jest.mock('../../src/lib/bots-library/read-library', () => ({ readLibrary: (state: unknown) => mockRead(state) }))
const mockViewer = jest.fn<Promise<LikeViewer>, [readonly string[]]>()

jest.mock('../../src/lib/bots-library/likes', () => ({
  ...jest.requireActual<object>('../../src/lib/bots-library/likes'),
  readLikeViewer: (ids: readonly string[]) => mockViewer(ids)
}))
let mockForwarded: string | null = null

jest.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers(mockForwarded === null ? {} : { 'x-forwarded-for': mockForwarded }))
}))
jest.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: 'title' | 'lead') => messages.en.BotsLibrary[key])
}))

const card = (n: number, rest: Partial<PublicBotCard> = {}): PublicBotCard => ({
  id: `00000000-0000-4000-8000-00000000000${String(n)}`,
  name: `Bot ${String(n)}`,
  tags: ['news'],
  description: '',
  language: 'uk',
  image: null,
  coverImage: null,
  coverColor: null,
  lastRunDay: null,
  likes: n,
  promoted: false,
  ...rest
})
const answer = (rest: Partial<LibraryAnswer> = {}): LibraryAnswer => ({
  cards: [card(1, { promoted: true }), card(2)],
  total: 2,
  page: 1,
  pageSize: 24,
  tags: [
    { tag: 'news', count: 2 },
    { tag: 'sport', count: 1 }
  ],
  languages: [
    { language: 'uk', count: 1 },
    { language: 'en', count: 1 }
  ],
  ...rest
})
const open = libraryStateOf({})
const visitor: LikeViewer = { kind: 'visitor' }

describe('the page of the bots library (task 25.3)', () => {
  it('shows the cards in a list, the count, a search with a button named for a screen reader, and the filters', () => {
    renderIn('en', <LibraryPage answer={answer()} state={open} viewer={visitor} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Bots library' })).toBeInTheDocument()
    const search = screen.getByRole('search', { name: 'Search the bots library' })
    expect(within(search).getByRole('searchbox')).toHaveValue('')
    expect(within(search).getByRole('button', { name: 'Search' })).toHaveAttribute('title', 'Search')
    expect(search).toHaveAttribute('action', '/en/bots-library')
    expect(search).toHaveAttribute('method', 'get')
    expect(screen.getAllByTestId('bot-card')).toHaveLength(2)
    expect(screen.getByTestId('library-count')).toHaveTextContent('2 bots found')
    expect(screen.getByTestId('bot-card-promoted')).toBeInTheDocument()
  })

  it('makes each filter a link that keeps the others, and marks the choice made', () => {
    const state = libraryStateOf({ tag: 'news', language: 'uk', order: 'newest', q: 'kyiv' })
    renderIn('en', <LibraryPage answer={answer()} state={state} viewer={visitor} />)

    const filters = screen.getByRole('group', { name: 'Filters' })
    const links = (name: string | RegExp): HTMLElement => within(filters).getByRole('link', { name })
    expect(links('Most liked')).toHaveAttribute('href', '/en/bots-library?q=kyiv&tag=news&language=uk')
    expect(links('Newest')).toHaveAttribute('aria-current', 'true')
    expect(links('Any language')).toHaveAttribute('href', '/en/bots-library?q=kyiv&tag=news&order=newest')
    expect(links('Українська')).toHaveAttribute('aria-current', 'true')
    // The tag chosen is taken away by its own link, another is added by its own
    expect(links(/^news/)).toHaveAttribute('aria-current', 'true')
    expect(links(/^news/)).toHaveAttribute('href', '/en/bots-library?q=kyiv&language=uk&order=newest')
    expect(links(/^sport/)).toHaveAttribute(
      'href',
      '/en/bots-library?q=kyiv&tag=news&tag=sport&language=uk&order=newest'
    )
  })

  it('keeps the choice in the search form, so that a new search keeps the filters', () => {
    const state = libraryStateOf({ tag: ['news', 'sport'], language: 'en', order: 'last-run', q: 'a "quoted" word' })
    renderIn('en', <LibraryPage answer={answer()} state={state} viewer={visitor} />)

    const search = screen.getByRole('search')
    expect(within(search).getByRole('searchbox')).toHaveValue('a "quoted" word')
    const hidden = [...search.querySelectorAll('input[type="hidden"]')].map(
      (input) => `${(input as HTMLInputElement).name}=${(input as HTMLInputElement).value}`
    )
    expect(hidden).toEqual(['tag=news', 'tag=sport', 'language=en', 'order=last-run'])
  })

  it('offers a tag that was chosen even when no bot of the search has it', () => {
    renderIn(
      'en',
      <LibraryPage answer={answer({ tags: [] })} state={libraryStateOf({ tag: 'old' })} viewer={visitor} />
    )

    expect(within(screen.getByRole('group', { name: 'Filters' })).getByRole('link', { name: 'old' })).toHaveAttribute(
      'aria-current',
      'true'
    )
  })

  it('puts the filters in a sidebar beside the cards, and the same choices in one folded line "Filters" where there is no room (I-215)', () => {
    renderIn('en', <LibraryPage answer={answer()} state={open} viewer={visitor} />)

    const sidebar = screen.getByRole('complementary', { name: 'Filters' })
    const wide = within(sidebar).getByTestId('library-filters')
    const folded = within(sidebar).getByTestId('library-filters-folded')
    // The search and the title stay over the whole width, outside of the sidebar and the cards
    expect(sidebar).not.toContainElement(screen.getByRole('search'))
    expect(sidebar).not.toContainElement(screen.getByRole('heading', { level: 1 }))
    expect(sidebar).not.toContainElement(screen.getAllByTestId('bot-card')[0] as HTMLElement)
    // Folded at first, a native details, so that it works with no script
    expect(folded.tagName).toBe('DETAILS')
    expect(folded).not.toHaveAttribute('open')
    expect(within(folded).getByText('Filters').tagName).toBe('SUMMARY')
    expect(within(folded).queryByText(/chosen/)).not.toBeInTheDocument()
    // Both hold every choice, as links that the address holds
    const hrefs = (root: HTMLElement): (string | null)[] =>
      within(root)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
    expect(hrefs(folded)).toEqual(hrefs(wide))
    expect(hrefs(wide)).toHaveLength(3 + 3 + 2)
    // The sidebar stays in view, and scrolls by itself when its tags are many
    expect(sidebar).toHaveClass('lg:sticky')
    expect(wide).toHaveClass('lg:overflow-y-auto')
  })

  it('says in the folded line how many choices are made, with the search text left out', () => {
    const state = libraryStateOf({ tag: ['news', 'sport'], language: 'uk', order: 'newest', q: 'kyiv' })
    renderIn('en', <LibraryPage answer={answer()} state={state} viewer={visitor} />)

    expect(within(screen.getByTestId('library-filters-folded')).getByText('4 chosen')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Filters' })).toBe(
      within(screen.getByTestId('library-filters')).getByRole('group')
    )
  })

  it('keeps the sidebar when the library is empty and when a search found nothing, so that a choice can be taken back there', () => {
    const none = renderIn(
      'en',
      <LibraryPage
        answer={answer({ cards: [], total: 0 })}
        state={libraryStateOf({ tag: 'sport', language: 'en' })}
        viewer={visitor}
      />
    )
    expect(screen.getByTestId('library-empty')).toBeInTheDocument()
    expect(within(screen.getByTestId('library-filters')).getByRole('link', { name: /^sport/ })).toHaveAttribute(
      'aria-current',
      'true'
    )
    expect(within(screen.getByTestId('library-filters-folded')).getByText('2 chosen')).toBeInTheDocument()
    none.unmount()

    renderIn('en', <LibraryPage answer={answer({ cards: [], total: 0 })} state={open} viewer={visitor} />)
    expect(screen.getByTestId('library-empty')).toBeInTheDocument()
    expect(screen.getByTestId('library-filters')).toBeInTheDocument()
  })

  it('says that the library is empty, and leads to making a bot', () => {
    renderIn(
      'en',
      <LibraryPage answer={answer({ cards: [], total: 0, tags: [], languages: [] })} state={open} viewer={visitor} />
    )

    const empty = screen.getByTestId('library-empty')
    expect(within(empty).getByRole('heading', { name: 'No bots here yet' })).toBeInTheDocument()
    expect(within(empty).getByRole('link', { name: 'Make a bot' })).toHaveAttribute('href', '/en/app')
    expect(screen.queryByTestId('bot-card')).not.toBeInTheDocument()
  })

  it('says that a search found nothing, and leads back to the whole library', () => {
    const state = libraryStateOf({ q: 'zzz', language: 'ru', order: 'newest' })
    renderIn('uk', <LibraryPage answer={answer({ cards: [], total: 0 })} state={state} viewer={visitor} />)

    const none = screen.getByTestId('library-empty')
    expect(within(none).getByRole('heading', { name: 'Ботів не знайдено' })).toBeInTheDocument()
    expect(within(none).getByRole('link', { name: 'Скинути пошук і фільтри' })).toHaveAttribute(
      'href',
      '/uk/bots-library?order=newest'
    )
  })

  it('has no pages for one page, and the way to the previous and the next for many', () => {
    const { unmount } = renderIn('en', <LibraryPage answer={answer()} state={open} viewer={visitor} />)
    expect(screen.queryByRole('navigation', { name: 'Pages of the library' })).not.toBeInTheDocument()
    unmount()

    const state = libraryStateOf({ q: 'x', page: '2' })
    renderIn('en', <LibraryPage answer={answer({ total: 60, page: 2 })} state={state} viewer={visitor} />)
    const pages = screen.getByRole('navigation', { name: 'Pages of the library' })
    expect(within(pages).getByText('Page 2 of 3')).toBeInTheDocument()
    expect(within(pages).getByRole('link', { name: 'Previous' })).toHaveAttribute('href', '/en/bots-library?q=x')
    expect(within(pages).getByRole('link', { name: 'Next' })).toHaveAttribute('href', '/en/bots-library?q=x&page=3')
  })

  it('has no way back from the first page and none forward from the last', () => {
    const first = renderIn('en', <LibraryPage answer={answer({ total: 60, page: 1 })} state={open} viewer={visitor} />)
    expect(screen.queryByRole('link', { name: 'Previous' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Next' })).toBeInTheDocument()
    first.unmount()

    renderIn(
      'en',
      <LibraryPage answer={answer({ total: 60, page: 3 })} state={libraryStateOf({ page: '3' })} viewer={visitor} />
    )
    expect(screen.queryByRole('link', { name: 'Next' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Previous' })).toHaveAttribute('rel', 'prev')
  })
})

describe('the route of the bots library (task 25.3)', () => {
  beforeEach(() => {
    mockRead.mockResolvedValue(answer())
    mockViewer.mockResolvedValue(visitor)
  })

  it('asks the API what the address asks, and shows a notice to an admin who previews the page', async () => {
    renderIn('en', await LibraryRoute({ access: 'preview', params: { q: 'kyiv', order: 'newest' } }))

    expect(mockRead).toHaveBeenCalledWith({ text: 'kyiv', tags: [], language: undefined, order: 'newest', page: 1 })
    expect(screen.getByTestId('hidden-content-notice')).toBeInTheDocument()
    expect(screen.getAllByTestId('bot-card')).toHaveLength(2)
    expect(mockViewer).toHaveBeenCalledWith([card(1).id, card(2).id])
  })

  it('asks the visitor to wait, in their language and with no card, when the API turns their address away (I-198)', async () => {
    mockRead.mockRejectedValue(new LibraryBusyError(42))

    renderIn('uk', await LibraryRoute({ access: 'visible', params: {} }))

    expect(screen.getByTestId('library-busy')).toHaveTextContent(messages.uk.BotsLibrary.busy.title)
    expect(screen.getByTestId('library-busy-wait')).toHaveTextContent('42')
    expect(screen.queryByTestId('bot-card')).not.toBeInTheDocument()
    expect(mockViewer).not.toHaveBeenCalled()
  })

  it('throws any other failure of the reading, for the error page', async () => {
    mockRead.mockRejectedValue(new Error('The API answered 503'))

    await expect(LibraryRoute({ access: 'visible', params: {} })).rejects.toThrow('503')
  })

  it('shows no notice to everyone, once the page is visible', async () => {
    renderIn('en', await LibraryRoute({ access: 'visible', params: {} }))

    expect(screen.queryByTestId('hidden-content-notice')).not.toBeInTheDocument()
  })

  it('is open to the search engines at its own address, and keeps them from a search, a filter, a later page and the preview', async () => {
    expect(await libraryMetadata('visible', {})).toEqual({
      title: 'Bots library',
      description: messages.en.BotsLibrary.lead
    })
    expect(await libraryMetadata('visible', { order: 'newest' })).not.toHaveProperty('robots')
    for (const params of [{ q: 'x' }, { tag: 'news' }, { language: 'en' }, { page: '2' }]) {
      expect(await libraryMetadata('visible', params)).toMatchObject({ robots: { index: false, follow: true } })
    }
    expect(await libraryMetadata('preview', {})).toMatchObject({ robots: { index: false, follow: false } })
  })
})

describe('the reader of the library (task 25.3)', () => {
  const { readLibrary } = jest.requireActual<typeof import('../../src/lib/bots-library/read-library')>(
    '../../src/lib/bots-library/read-library'
  )

  it('asks the API for the page the address asks, and throws when the API does not answer', async () => {
    const asked = stubApi({ 'POST /api/bots-library/search': () => json(answer()) })

    expect(
      await readLibrary(libraryStateOf({ q: 'kyiv', tag: 'news', language: 'en', order: 'newest', page: '2' }))
    ).toEqual(answer())
    expect(asked).toEqual([
      {
        method: 'POST',
        path: '/api/bots-library/search',
        body: { text: 'kyiv', tags: ['news'], language: 'en', order: 'newest', page: 2 }
      }
    ])

    stubApi({ 'POST /api/bots-library/search': () => json({ code: 'internal', message: 'Down' }, 503) })
    await expect(readLibrary(open)).rejects.toThrow('503')
  })

  it('passes on the visitor’s address as the proxy wrote it, and throws the request to wait for a 429 (I-198)', async () => {
    const forwarded: (string | null)[] = []
    globalThis.fetch = ((request: Request): Promise<Response> => {
      forwarded.push(request.headers.get('x-forwarded-for'))
      return Promise.resolve(
        new Response('{}', { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '7' } })
      )
    }) as typeof fetch
    mockForwarded = '203.0.113.7'

    const error: unknown = await readLibrary(open).catch((caught: unknown) => caught)

    expect(forwarded).toEqual(['203.0.113.7'])
    expect(error).toBeInstanceOf(LibraryBusyError)
    expect((error as LibraryBusyError).retryAfterSeconds).toBe(7)
    mockForwarded = null
  })

  it('reads the wait of an answer: the seconds named, kept within a few minutes, and a default for none', () => {
    const answerOf = (status: number, retryAfter?: string): Response =>
      new Response('{}', { status, headers: retryAfter === undefined ? {} : { 'retry-after': retryAfter } })

    expect(busyOf(answerOf(200))).toBeUndefined()
    expect(busyOf(answerOf(503, '5'))).toBeUndefined()
    expect(busyOf(answerOf(429, '12'))?.retryAfterSeconds).toBe(12)
    expect(busyOf(answerOf(429, '99999'))?.retryAfterSeconds).toBe(300)
    expect(busyOf(answerOf(429))?.retryAfterSeconds).toBe(30)
    expect(busyOf(answerOf(429, 'soon'))?.retryAfterSeconds).toBe(30)
    expect(busyOf(answerOf(429, '0'))?.retryAfterSeconds).toBe(30)
  })
})
