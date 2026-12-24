import type { PublicBotCard } from '@quaerentor/contracts'
import { fireEvent, screen, within } from '@testing-library/react'
import { BotCard } from '../../src/components/bots-library/bot-card'
import { renderIn } from './render'

const ID = '00000000-0000-4000-8000-0000000000b1'
const card = (rest: Partial<PublicBotCard> = {}): PublicBotCard => ({
  id: ID,
  name: 'Kyiv weather',
  tags: ['weather', 'kyiv'],
  description: 'Rain and sun, every morning.',
  language: 'en',
  image: null,
  coverImage: null,
  coverColor: null,
  lastRunDay: '2026-12-09',
  likes: 12,
  promoted: false,
  ...rest
})

describe('the card of a bot of the bots library (task 25.3)', () => {
  it('shows the name as a link to the page of the bot, the tags, the beginning of the description, the likes and the day of the last run', () => {
    renderIn('en', <BotCard bot={card()} />)

    const article = screen.getByTestId('bot-card')
    expect(within(article).getByRole('link', { name: 'Kyiv weather' })).toHaveAttribute(
      'href',
      `/en/bots-library/${ID}`
    )
    expect(
      within(article)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['weather', 'kyiv'])
    expect(within(article).getByText('Rain and sun, every morning.')).toBeInTheDocument()
    expect(screen.getByTestId('bot-card-likes')).toHaveTextContent('12 likes')
    expect(screen.getByTestId('bot-card-last-run')).toHaveTextContent('Last run: Dec 9, 2026')
    expect(within(screen.getByTestId('bot-card-last-run')).getByText(/Dec 9/)).toHaveAttribute('datetime', '2026-12-09')
    expect(screen.getByTestId('bot-card-language')).toHaveTextContent('English')
    expect(screen.queryByTestId('bot-card-promoted')).not.toBeInTheDocument()
  })

  it.each([
    ['uk', 'Останній запуск:', '1 вподобання', 'Рекомендовано'],
    ['ru', 'Последний запуск:', '1 отметка «нравится»', 'Рекомендуется'],
    ['en', 'Last run:', '1 like', 'Promoted']
  ] as const)('speaks %s, and marks a promoted bot', (locale, lastRun, likes, promoted) => {
    renderIn(locale, <BotCard bot={card({ likes: 1, promoted: true })} />)

    expect(screen.getByTestId('bot-card-last-run')).toHaveTextContent(lastRun)
    expect(screen.getByTestId('bot-card-likes')).toHaveTextContent(likes)
    expect(screen.getByTestId('bot-card-promoted')).toHaveTextContent(promoted)
  })

  it('says a bot has not run yet, and holds nothing for what it has none of', () => {
    renderIn('en', <BotCard bot={card({ lastRunDay: null, tags: [], description: '', likes: 0 })} />)

    expect(screen.getByTestId('bot-card-last-run')).toHaveTextContent('Not run yet')
    expect(screen.getByTestId('bot-card-likes')).toHaveTextContent('0 likes')
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('shows the first letter and the neutral cover for a bot with no picture', () => {
    const { container } = renderIn('en', <BotCard bot={card()} />)

    expect(container.querySelectorAll('img')).toHaveLength(0)
    expect(screen.getByText('K')).toBeInTheDocument()
    expect(container.querySelector('.bg-muted')).not.toBeNull()
  })

  it('has a mark in the place of the picture for a name with no letter', () => {
    renderIn('en', <BotCard bot={card({ name: ' ' })} />)

    expect(screen.getByText('?')).toBeInTheDocument()
  })

  it('shows the cover and the picture of a bot that has them', () => {
    const { container } = renderIn(
      'en',
      <BotCard bot={card({ image: '/api/files/bot-images/a.jpg', coverImage: '/api/files/bot-images/b.jpg' })} />
    )

    expect([...container.querySelectorAll('img')].map((image) => image.getAttribute('src'))).toEqual([
      '/api/files/bot-images/b.jpg',
      '/api/files/bot-images/a.jpg'
    ])
  })

  it('falls back to the first letter and the colour when a picture cannot be read', () => {
    const { container } = renderIn(
      'en',
      <BotCard bot={card({ image: '/api/files/bot-images/a.jpg', coverColor: 'teal' })} />
    )

    fireEvent.error(container.querySelector('img') as HTMLImageElement)

    expect(container.querySelectorAll('img')).toHaveLength(0)
    expect(screen.getByText('K')).toBeInTheDocument()
    expect(container.querySelector('.bg-teal-200')).not.toBeNull()
  })

  it('falls back at once for a picture that failed before the page woke up', () => {
    const complete = jest.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true)
    const width = jest.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(0)
    try {
      const { container } = renderIn('en', <BotCard bot={card({ image: '/api/files/bot-images/a.jpg' })} />)

      expect(container.querySelectorAll('img')).toHaveLength(0)
      expect(screen.getByText('K')).toBeInTheDocument()
    } finally {
      complete.mockRestore()
      width.mockRestore()
    }
  })
})
