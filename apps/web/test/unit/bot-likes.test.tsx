import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { BotCard } from '../../src/components/bots-library/bot-card'
import { LIKE_PLACE, LikeControl } from '../../src/components/bots-library/like-control'
import { LibraryPreview } from '../../src/components/bots/library/library-preview'
import { LIKE_VIEWER, thumbOf, THUMB, type LikeViewer } from '../../src/lib/bots-library/likes'
import { publicBotCardOf } from '@quaerentor/contracts'
import { json, refusal, stubApi } from './api-stub'
import { PUBLIC_BOT_ID, publicBot, publicRuns } from './public-bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/bots-library', useRouter: () => mockRouter }))

const LIKE = `/api/bots-library/bots/${PUBLIC_BOT_ID}/like`
const NEXT = `/bots-library/${PUBLIC_BOT_ID}`
const control = (change: Partial<Parameters<typeof LikeControl>[0]> = {}): Parameters<typeof LikeControl>[0] => ({
  botId: PUBLIC_BOT_ID,
  name: 'Kyiv news',
  likes: 3,
  thumb: THUMB.Press,
  liked: false,
  place: LIKE_PLACE.Page,
  next: NEXT,
  ...change
})

beforeEach(() => {
  mockRouter.refresh.mockClear()
})

describe('the thumb of a bot, for each viewer (task 25.5)', () => {
  const user = (liked: string[], own: string[]): LikeViewer => ({ kind: LIKE_VIEWER.User, likes: { liked, own } })

  it('leads a visitor to the sign-in, and the user to press, unless the bot is theirs or the answer is not known', () => {
    expect(thumbOf({ kind: LIKE_VIEWER.Visitor }, PUBLIC_BOT_ID)).toEqual({ thumb: THUMB.SignIn, liked: false })
    expect(thumbOf(user([PUBLIC_BOT_ID], []), PUBLIC_BOT_ID)).toEqual({ thumb: THUMB.Press, liked: true })
    expect(thumbOf(user([], []), PUBLIC_BOT_ID)).toEqual({ thumb: THUMB.Press, liked: false })
    expect(thumbOf(user([], [PUBLIC_BOT_ID]), PUBLIC_BOT_ID)).toEqual({ thumb: THUMB.Own, liked: false })
    expect(thumbOf({ kind: LIKE_VIEWER.Unavailable }, PUBLIC_BOT_ID)).toEqual({ thumb: THUMB.Count, liked: false })
  })
})

describe('the thumb on the page of a bot (task 25.5)', () => {
  it.each(['en', 'uk', 'ru'] as const)(
    'leads a visitor to the sign-in, which brings them back to the page, in %s',
    (locale) => {
      renderIn(locale, <LikeControl {...control({ thumb: THUMB.SignIn })} />)

      expect(screen.getByTestId('like-sign-in')).toHaveAttribute(
        'href',
        `/${locale}/sign-in?next=${encodeURIComponent(NEXT)}`
      )
    }
  )

  it('likes with one press, takes the like back with the second, and takes the count from the answer', async () => {
    let liked = false
    const asked = stubApi({
      [`PUT ${LIKE}`]: () => json({ liked: (liked = true), likes: 4 }),
      [`DELETE ${LIKE}`]: () => json({ liked: (liked = false), likes: 3 })
    })
    renderIn('en', <LikeControl {...control()} />)
    const button = screen.getByRole('button', { name: 'Like' })
    expect(button).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(button)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Like' })).toHaveAttribute('aria-pressed', 'true')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Like' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Like' })).toHaveAttribute('aria-pressed', 'false')
    })

    expect(asked.map(({ method }) => method)).toEqual(['PUT', 'DELETE'])
    expect(liked).toBe(false)
    expect(mockRouter.refresh).toHaveBeenCalledTimes(2)
  })

  it('starts pressed for a bot the user liked, and then a press takes the like back', async () => {
    const asked = stubApi({ [`DELETE ${LIKE}`]: () => json({ liked: false, likes: 2 }) })
    renderIn('en', <LikeControl {...control({ liked: true })} />)

    fireEvent.click(screen.getByRole('button', { name: 'Like' }))

    await waitFor(() => {
      expect(asked).toEqual([{ method: 'DELETE', path: LIKE, body: undefined }])
    })
  })

  it('is off while a press is on its way, so that two presses make one request', async () => {
    let answer: (response: Response) => void = () => undefined
    const asked = stubApi({
      [`PUT ${LIKE}`]: () =>
        new Promise<Response>((resolve) => {
          answer = resolve
        })
    })
    renderIn('en', <LikeControl {...control()} />)
    const button = screen.getByRole('button', { name: 'Like' })

    fireEvent.click(button)
    fireEvent.click(button)

    await waitFor(() => {
      expect(button).toBeDisabled()
    })
    expect(asked).toHaveLength(1)
    await act(async () => {
      answer(json({ liked: true, likes: 4 }))
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Like' })).toBeEnabled()
    })
  })

  it('tells that a user asked too often, and keeps the state it had', async () => {
    stubApi({ [`PUT ${LIKE}`]: () => refusal('too_many_attempts', 429) })
    renderIn('en', <LikeControl {...control()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Like' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts. Try again a little later.')
    expect(screen.getByRole('button', { name: 'Like' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('shows the owner a line instead of a button, and shows nothing where the viewer cannot be told', () => {
    const owner = renderIn('en', <LikeControl {...control({ thumb: THUMB.Own })} />)
    expect(screen.getByTestId('like-own')).toHaveTextContent('your own like counts for nothing')
    expect(screen.queryByRole('button')).toBeNull()
    owner.unmount()

    const unknown = renderIn('en', <LikeControl {...control({ thumb: THUMB.Count })} />)
    expect(unknown.container).toBeEmptyDOMElement()
  })
})

describe('the thumb on the card of a bot (task 25.5)', () => {
  const card = publicBotCardOf(publicBot())

  it('is a thumb and the count, which a press changes, inside the card whose whole face is a link', async () => {
    stubApi({ [`PUT ${LIKE}`]: () => json({ liked: true, likes: 4 }) })
    renderIn('en', <BotCard bot={card} likeAction={<LikeControl {...control({ place: LIKE_PLACE.Card })} />} />)
    const thumb = screen.getByRole('button', { name: 'Like the bot Kyiv news' })
    expect(thumb).toHaveTextContent('3 likes')
    expect(thumb).toHaveClass('z-10')

    fireEvent.click(thumb)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Like the bot Kyiv news' })).toHaveTextContent('4 likes')
    })
    expect(screen.getByRole('button', { name: 'Like the bot Kyiv news' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('leads a visitor to the sign-in from the thumb, with the count', () => {
    renderIn(
      'uk',
      <BotCard
        bot={card}
        likeAction={
          <LikeControl {...control({ place: LIKE_PLACE.Card, thumb: THUMB.SignIn, next: '/bots-library?page=2' })} />
        }
      />
    )

    const link = screen.getByRole('link', { name: 'Увійдіть, щоб вподобати бота «Kyiv news»' })
    expect(link).toHaveAttribute('href', '/uk/sign-in?next=%2Fbots-library%3Fpage%3D2')
    expect(link).toHaveTextContent('3 вподобання')
  })

  it('shows the count alone to the owner of the bot, and to no one when no thumb is given', () => {
    renderIn(
      'en',
      <BotCard bot={card} likeAction={<LikeControl {...control({ place: LIKE_PLACE.Card, thumb: THUMB.Own })} />} />
    )
    expect(screen.getByTestId('bot-card-likes')).toHaveTextContent('3 likes')
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('the preview of a bot in the cabinet (task 25.5)', () => {
  it('shows the card and the page as everyone would see them, with no thumb and no copy button, out of reach of a press', () => {
    renderIn('en', <LibraryPreview bot={publicBot()} runs={publicRuns} profile={{ public: false }} />)

    expect(screen.getByRole('heading', { name: 'Preview' })).toBeInTheDocument()
    expect(screen.getByTestId('preview-card')).toHaveAttribute('inert')
    expect(screen.getByTestId('preview-card')).toHaveTextContent('Kyiv news')
    expect(screen.getByTestId('preview-card')).toHaveTextContent('3 likes')
    expect(screen.getByTestId('preview-page')).toHaveTextContent('About this bot')
    expect(screen.queryByTestId('public-bot-actions')).toBeNull()
    expect(screen.queryByRole('button', { name: /like/i })).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('not seen by others now')
    expect(screen.queryByRole('link', { name: 'See it in the library' })).toBeNull()
  })

  it.each([
    ['en', 'See it in the library'],
    ['uk', 'Побачити в бібліотеці'],
    ['ru', 'Увидеть в библиотеке']
  ] as const)('links to the bot in the library, in %s, while it is public', (locale, name) => {
    renderIn(locale, <LibraryPreview bot={publicBot()} runs={[]} profile={{ public: true }} />)

    expect(screen.getByRole('link', { name })).toHaveAttribute('href', `/${locale}/bots-library/${PUBLIC_BOT_ID}`)
    expect(screen.queryByRole('status')).toBeNull()
  })
})
