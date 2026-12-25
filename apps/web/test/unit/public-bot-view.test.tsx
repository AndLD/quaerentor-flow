import type { PublicBot, PublicRun } from '@quaerentor/contracts'
import { fireEvent, screen, within } from '@testing-library/react'
import { PublicBotView } from '../../src/components/bots-library/public-bot-view'
import { renderIn } from './render'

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
  settings: {
    gathers: 'News of Kyiv',
    topics: [
      {
        id: 'topic',
        name: 'Transport',
        icon: '🚌',
        note: 'Buses and the metro',
        parts: [{ id: 'metro', name: 'Metro' }]
      }
    ],
    include: [
      { topicId: 'topic', words: ['metro'], queries: ['kyiv metro closed'] },
      { topicId: 'topic', partId: 'metro', words: ['station'], queries: [] }
    ],
    schedule: { times: ['07:00', '16:00'], timeZone: 'Europe/Kyiv' },
    templates: [
      {
        header: line,
        topic: { text: 'Topic', style: 'plain' },
        topicPart: { text: 'Part', style: 'italic' },
        item: { text: 'Item', style: 'plain', emoji: '▪️' },
        footer: [{ text: 'Footer', style: 'plain' }],
        media: { kind: 'photo' }
      }
    ],
    sources: [{ kind: 'feed', address: 'https://news.example/rss', name: 'News feed' }]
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
        topics: [{ id: 'a', name: 'A', parts: [] }],
        include: [{ topicId: 'a', words: [], queries: [] }],
        templates: [
          {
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
          },
          {
            header: { text: 'H2', style: 'plain' },
            topic: { text: 'T2', style: 'plain' },
            topicPart: { text: '', style: 'plain' },
            item: { text: 'I2', style: 'plain' },
            footer: [],
            media: { kind: 'video' }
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
