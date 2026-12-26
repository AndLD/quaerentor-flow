import type {
  Account,
  AdminBotsLibraryList,
  AdminLibraryBot,
  AdminUserDetail,
  OwnAccess,
  Permission
} from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import BotsLibraryPage from '../../src/app/[locale]/admin/bots-library/page'
import { PublishRightCard } from '../../src/components/admin/publish-right-card'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockPost = jest.fn<Promise<unknown>, [string, unknown]>()
const mockGet = jest.fn<Promise<unknown>, [string]>()
const mockRefreshLanding = jest.fn<Promise<boolean>, []>()

jest.mock('../../src/lib/bots-library/refresh-landing-bots', () => ({ refreshLandingBots: () => mockRefreshLanding() }))
jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () =>
    Promise.resolve({
      POST: (path: string, init: unknown) => mockPost(path, init),
      GET: (path: string) => mockGet(path)
    })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/bots-library',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const admin = {
  id: 'a',
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  timeZone: 'Europe/Kyiv'
} as Account
const ROLE = '00000000-0000-4000-8000-000000000001'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const OTHER_BOT = '00000000-0000-4000-8000-0000000000b2'
const USER = '00000000-0000-4000-8000-0000000000a1'
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: ROLE, name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const bot = (rest: Partial<AdminLibraryBot> = {}): AdminLibraryBot => ({
  botId: BOT,
  name: 'Kyiv weather',
  owner: { id: USER, email: 'ann@example.com', name: 'Ann' },
  anonymous: false,
  tags: ['weather', 'kyiv'],
  state: 'public',
  hiddenBy: null,
  publishedAt: '2026-12-20T23:30:00.000Z',
  blockedAt: null,
  blockedReason: null,
  promotedOrder: null,
  landingOrder: null,
  likes: 4,
  copies: 3,
  copiers: 2,
  snapshotId: null,
  review: {
    state: 'none',
    reason: null,
    basis: null,
    ruleTags: null,
    askedAt: null,
    decidedAt: null,
    changedSinceApproval: false,
    waitingAt: null,
    differences: []
  },
  ...rest
})
const list = (bots: AdminLibraryBot[], rest: Partial<AdminBotsLibraryList> = {}): AdminBotsLibraryList => ({
  bots,
  statistics: {
    public: 1,
    blocked: 0,
    hidden: 0,
    promoted: 0,
    landing: 0,
    waiting: 0,
    changed: 0,
    likes: 4,
    copies: 3,
    copiers: 2
  },
  total: bots.length,
  page: 1,
  pages: 1,
  ...rest
})
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })
const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const manager = [PERMISSION.BotsLibraryView, PERMISSION.BotsLibraryManage]

function readsAre(read: AdminBotsLibraryList): void {
  mockPost.mockImplementation(() => Promise.resolve({ data: read, response: { status: 200 } }))
}

beforeEach(() => {
  mockPost.mockReset()
  mockGet.mockReset()
  // The review is off for everyone until an admin turns it on
  mockGet.mockResolvedValue({
    data: { unpaid: false, paid: false, rules: [], availableTags: [], updatedAt: null },
    response: { status: 200 }
  })
  mockRefreshLanding.mockReset()
  mockRefreshLanding.mockResolvedValue(true)
  mockSession.mockResolvedValue(admin)
  mockAccess.mockResolvedValue(access(manager))
  readsAre(list([bot()]))
})

/** Stubs the calls of the browser, then draws the page: the page's client takes the stub that stands when it is made. */
async function open(routes: Parameters<typeof stubApi>[0]): Promise<ReturnType<typeof stubApi>> {
  const asked = stubApi(routes)
  renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))
  return asked
}

describe('the page of the bots library in the admin area', () => {
  it('is a page of its own in the group of the bots, named so that it is not taken for the library of sources', () => {
    const page = adminPageAt('/bots-library')

    expect(page).toMatchObject({ label: 'botsLibrary', group: 'bots' })
    expect(isOpenTo(page, [PERMISSION.BotsLibraryView])).toBe(true)
    expect(isOpenTo(page, [PERMISSION.BotsLibraryManage])).toBe(true)
    expect(isOpenTo(page, [PERMISSION.LibraryManage, PERMISSION.LibraryReview, PERMISSION.BotsView])).toBe(false)
    expect(isOpenTo(adminPageAt('/library'), [PERMISSION.BotsLibraryView])).toBe(false)
    expect(ADMIN_PAGES.filter(({ group }) => group === 'bots').map(({ path }) => path)).toContain('/bots-library')
  })

  it('does not exist without a permission of the bots library', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.LibraryManage, PERMISSION.BotsView]))
    await expect(BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) })).rejects.toThrow('NOT_FOUND')
  })

  it('reads the first page and shows the figures, each bot with its owner, its counts and its places', async () => {
    readsAre(
      list(
        [
          bot({ promotedOrder: 2, landingOrder: 5 }),
          bot({
            botId: OTHER_BOT,
            name: 'Coins',
            anonymous: true,
            state: 'blocked',
            blockedAt: '2026-12-21T10:00:00.000Z',
            blockedReason: 'Spam',
            likes: 0,
            copies: 0,
            copiers: 0
          })
        ],
        {
          statistics: {
            public: 7,
            blocked: 1,
            hidden: 2,
            promoted: 1,
            landing: 1,
            waiting: 3,
            changed: 1,
            likes: 40,
            copies: 30,
            copiers: 20
          }
        }
      )
    )
    renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))

    expect(mockPost).toHaveBeenCalledWith('/admin/bots-library/search', { body: {} })
    expect(screen.getByRole('heading', { level: 1, name: 'Bots library' })).toBeInTheDocument()
    const figures = within(screen.getByRole('region', { name: 'The library in figures' }))
    expect(figures.getByText('Seen by everyone').nextElementSibling).toHaveTextContent('7')
    expect(figures.getByText('Blocked').nextElementSibling).toHaveTextContent('1')
    expect(figures.getByText('People who copied').nextElementSibling).toHaveTextContent('20')
    const items = within(screen.getByRole('list', { name: 'Bots of the library' })).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Owner: ann@example.com')
    expect(items[0]).toHaveTextContent('Promoted, place 2')
    expect(items[0]).toHaveTextContent('Marked for the landing page, place 5')
    // The day is written in the admin's zone: 23:30 UTC is the next day in Kyiv
    expect(items[0]).toHaveTextContent('published Dec 21, 2026')
    expect(items[1]).toHaveTextContent('Owner: ann@example.com · published anonymously')
    expect(items[1]).toHaveTextContent('Reason: Spam')
    expect(items[1]).toHaveTextContent('Not promoted')
  })

  it('says why a published bot is not seen, in the three languages', async () => {
    readsAre(list([bot({ state: 'hidden', hiddenBy: 'user-may-not-publish' })]))
    renderIn('uk', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))

    expect(screen.getByText('Право користувача публікувати забрано')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Бібліотека ботів' })).toBeInTheDocument()
  })

  it.each([
    ['en', /The author is told when a bot gets its first place/, /The author is told that the bot was chosen/],
    ['uk', /Автора повідомляють, коли бот отримує перше місце/, /Автора повідомляють, що бота обрано/],
    ['ru', /Автора уведомляют, когда бот получает первое место/, /Автора уведомляют, что бот выбран/]
  ] as const)(
    'says in %s beside the place among the promoted and the mark for the landing page that the author is told (I-200)',
    async (locale, promotion, landing) => {
      readsAre(list([bot()]))
      renderIn(locale, await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))

      expect(screen.getByText(promotion)).toBeInTheDocument()
      expect(screen.getByText(landing)).toBeInTheDocument()
    }
  )

  it('shows an admin who only views the list and no button to change anything', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.BotsLibraryView]))
    renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))

    expect(screen.getByText('Kyiv weather')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Block|Promote|Mark for the landing page/ })).not.toBeInTheDocument()
  })

  it('searches with the filter, the order and the tag, and turns the pages of that search', async () => {
    const next = list([bot({ name: 'Second page bot', botId: OTHER_BOT })], { total: 30, page: 2, pages: 2 })
    const asked = await open({ 'POST /api/admin/bots-library/search': () => json(next) })

    fireEvent.change(screen.getByLabelText('Search by a bot’s name, its owner’s email or an id'), {
      target: { value: ' kyiv ' }
    })
    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'public' } })
    fireEvent.change(screen.getByLabelText('Order'), { target: { value: 'likes' } })
    fireEvent.change(screen.getByLabelText('Tag'), { target: { value: 'weather' } })
    press('Search')

    expect(await screen.findByText('Second page bot')).toBeInTheDocument()
    expect(asked[0]?.body).toEqual({ search: 'kyiv', tag: 'weather', show: 'public', sort: 'likes', page: 1 })
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()

    // The next typing does not change what the pages ask for
    fireEvent.change(screen.getByLabelText('Tag'), { target: { value: 'other' } })
    press('Previous page')
    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })
    expect(asked[1]?.body).toEqual({ search: 'kyiv', tag: 'weather', show: 'public', sort: 'likes', page: 1 })
  })

  it('blocks a bot with a reason, which must be written, and shows it blocked at once', async () => {
    const asked = await open({
      [`PUT /api/admin/bots-library/${BOT}/block`]: () =>
        json(bot({ state: 'blocked', blockedAt: '2026-12-21T10:00:00.000Z', blockedReason: 'Spam' }))
    })

    press('Block this bot')
    expect(screen.getByText(/Block Kyiv weather\? It leaves the library at once/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Block it now' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Spam' } })
    press('Block it now')

    expect(await screen.findByText('Reason: Spam')).toBeInTheDocument()
    expect(asked).toEqual([{ method: 'PUT', path: `/api/admin/bots-library/${BOT}/block`, body: { reason: 'Spam' } }])
    expect(screen.getByRole('button', { name: 'End the block' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Block this bot' })).not.toBeInTheDocument()
  })

  it('ends the block after a confirmation', async () => {
    readsAre(list([bot({ state: 'blocked', blockedAt: '2026-12-21T10:00:00.000Z', blockedReason: 'Spam' })]))
    const asked = await open({ [`DELETE /api/admin/bots-library/${BOT}/block`]: () => json(bot()) })

    press('End the block')
    press('End the block now')

    expect(await screen.findByRole('button', { name: 'Block this bot' })).toBeInTheDocument()
    expect(asked).toEqual([{ method: 'DELETE', path: `/api/admin/bots-library/${BOT}/block`, body: undefined }])
  })

  it('sets a place among the promoted and on the landing page, and takes each away', async () => {
    const asked = await open({
      [`PUT /api/admin/bots-library/${BOT}/promotion`]: () => json(bot({ promotedOrder: 3 })),
      [`DELETE /api/admin/bots-library/${BOT}/promotion`]: () => json(bot()),
      [`PUT /api/admin/bots-library/${BOT}/landing`]: () => json(bot({ landingOrder: 1 }))
    })

    fireEvent.change(screen.getByLabelText('Place among the promoted'), { target: { value: '3' } })
    press('Promote')
    expect(await screen.findByText('Promoted, place 3')).toBeInTheDocument()
    expect(screen.getByLabelText('Place among the promoted')).toHaveValue(3)

    press('Take out of the promoted')
    expect(await screen.findByText('Not promoted')).toBeInTheDocument()
    expect(screen.getByLabelText('Place among the promoted')).toHaveValue(null)

    fireEvent.change(screen.getByLabelText('Place on the landing page'), { target: { value: '1' } })
    press('Mark for the landing page')
    expect(await screen.findByText('Marked for the landing page, place 1')).toBeInTheDocument()
    // Each act ends the landing page's kept list of bots, so that it shows there at once (task 25.8)
    expect(mockRefreshLanding).toHaveBeenCalledTimes(3)
    expect(asked.map(({ method, path, body }) => [method, path.split('/').at(-1), body])).toEqual([
      ['PUT', 'promotion', { order: 3 }],
      ['DELETE', 'promotion', undefined],
      ['PUT', 'landing', { order: 1 }]
    ])
  })

  it('refuses a place that is not a whole number from 1 without asking the API', async () => {
    const asked = await open({})

    fireEvent.change(screen.getByLabelText('Place among the promoted'), { target: { value: '0' } })
    press('Promote')

    expect(await screen.findByText('A whole number from 1 to 9999.')).toBeInTheDocument()
    expect(asked).toEqual([])
  })
})

describe('the faults and the corners of the page of the bots library', () => {
  it('says that nothing matches, and names an owner by their name or their id where there is no email', async () => {
    readsAre(list([]))
    renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))
    expect(screen.getByText('No bot matches.')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Pages of the list' })).not.toBeInTheDocument()
  })

  it('names the owner by name, then by id, and shows no tags line for a bot with none', async () => {
    readsAre(
      list([
        bot({ tags: [], owner: { id: USER, email: null, name: 'Ann' } }),
        bot({ botId: OTHER_BOT, name: 'Other', tags: [], owner: { id: USER, email: null, name: null } })
      ])
    )
    renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))
    expect(screen.getByText('Owner: Ann')).toBeInTheDocument()
    expect(screen.getByText(`Owner: ${USER}`)).toBeInTheDocument()
    expect(screen.queryByText(/^Tags:/)).not.toBeInTheDocument()
  })

  it('tells a tag or a search that the API would refuse, and asks nothing', async () => {
    const asked = await open({})

    fireEvent.change(screen.getByLabelText('Tag'), { target: { value: '#news' } })
    press('Search')
    expect(await screen.findByText(/A tag is letters, digits, spaces/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Tag'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Search by a bot’s name, its owner’s email or an id'), {
      target: { value: 'x'.repeat(101) }
    })
    press('Search')
    expect(await screen.findByText('The search can be at most 100 characters.')).toBeInTheDocument()
    expect(asked).toEqual([])
  })

  it('shows what the API refused of a block, and of a search', async () => {
    const asked = await open({
      [`PUT /api/admin/bots-library/${BOT}/block`]: () => refusal('not_found', 404),
      'POST /api/admin/bots-library/search': () => refusal('not_found', 404)
    })

    press('Block this bot')
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Spam' } })
    press('Block it now')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    press('Cancel')
    expect(screen.getByRole('button', { name: 'Block this bot' })).toBeInTheDocument()

    press('Search')
    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0)
  })

  it('refuses a mark that the API refused, and takes the next page of the same search', async () => {
    readsAre(list([bot()], { total: 30, page: 1, pages: 2 }))
    const asked = await open({
      [`PUT /api/admin/bots-library/${BOT}/landing`]: () => refusal('not_found', 404),
      'POST /api/admin/bots-library/search': () =>
        json(list([bot({ name: 'Page two' })], { total: 30, page: 2, pages: 2 }))
    })

    fireEvent.change(screen.getByLabelText('Place on the landing page'), { target: { value: '2' } })
    press('Mark for the landing page')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()
    press('Next page')
    expect(await screen.findByText('Page two')).toBeInTheDocument()
    expect(asked.at(-1)?.body).toMatchObject({ page: 2 })
  })

  it('shows the bot that is not published, and the one that is kept away by a review', async () => {
    readsAre(
      list([
        bot({ state: 'unpublished', publishedAt: null, promotedOrder: 1 }),
        bot({ botId: OTHER_BOT, name: 'Waiting', state: 'hidden', hiddenBy: 'review' })
      ])
    )
    renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({}) }))
    expect(screen.getByText('Not published')).toBeInTheDocument()
    expect(screen.getByText('Waits for a review, or was rejected in one')).toBeInTheDocument()
  })
})

describe('the right to publish on the page of a user', () => {
  const detail = (publishRight: AdminUserDetail['publishRight']): AdminUserDetail => ({
    user: {
      id: USER,
      email: 'ann@example.com',
      name: 'Ann',
      access: 'active',
      plan: 'free',
      admin: false,
      tags: [],
      createdAt: '2026-12-17T10:00:00.000Z'
    },
    bots: [],
    limits: {} as AdminUserDetail['limits'],
    testMode: { closed: false },
    serviceKeys: { on: false, regionHint: false },
    legalAcceptances: [],
    publishRight
  })

  it('takes the right with a reason, and gives it back after a confirmation', async () => {
    const changed = jest.fn()
    const asked = stubApi({
      [`PUT /api/admin/users/${USER}/publish-right`]: () =>
        json({ mayPublish: false, reason: 'Abuse', publishedBots: 2 }),
      [`DELETE /api/admin/users/${USER}/publish-right`]: () =>
        json({ mayPublish: true, reason: null, publishedBots: 2 })
    })

    renderIn(
      'en',
      <PublishRightCard
        detail={detail({ mayPublish: true, reason: null, publishedBots: 2 })}
        canManage
        onChanged={changed}
      />
    )

    expect(screen.getByText('The user may publish · 2 bots are switched into the library')).toBeInTheDocument()
    press('Take the right to publish')
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Abuse' } })
    press('Take it now')
    await waitFor(() => {
      expect(changed).toHaveBeenCalledWith({ mayPublish: false, reason: 'Abuse', publishedBots: 2 })
    })
    expect(asked[0]).toMatchObject({ method: 'PUT', body: { reason: 'Abuse' } })
  })

  it('shows the reason of a right taken, and the button to give it back to an admin who manages it only', () => {
    const taken = detail({ mayPublish: false, reason: 'Abuse', publishedBots: 1 })
    const { unmount } = renderIn('en', <PublishRightCard detail={taken} canManage onChanged={jest.fn()} />)

    expect(screen.getByText('The right to publish is taken · 1 bot is switched into the library')).toBeInTheDocument()
    expect(screen.getByText('Reason: Abuse')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Give the right back' })).toBeInTheDocument()
    unmount()

    renderIn('ru', <PublishRightCard detail={taken} canManage={false} onChanged={jest.fn()} />)
    expect(screen.getByText(/Право публиковать отобрано/)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  const noEmail = (of: AdminUserDetail): AdminUserDetail => ({ ...of, user: { ...of.user, email: null } })

  it('gives the right back after a confirmation, and shows what the API refused of taking it', async () => {
    const changed = jest.fn()
    const asked = stubApi({
      [`DELETE /api/admin/users/${USER}/publish-right`]: () =>
        json({ mayPublish: true, reason: null, publishedBots: 1 }),
      [`PUT /api/admin/users/${USER}/publish-right`]: () => refusal('not_found', 404)
    })
    const { unmount } = renderIn(
      'en',
      <PublishRightCard
        detail={detail({ mayPublish: false, reason: 'Abuse', publishedBots: 1 })}
        canManage
        onChanged={changed}
      />
    )

    press('Give the right back')
    press('Give it back now')
    await waitFor(() => {
      expect(changed).toHaveBeenCalledWith({ mayPublish: true, reason: null, publishedBots: 1 })
    })
    expect(asked).toEqual([{ method: 'DELETE', path: `/api/admin/users/${USER}/publish-right`, body: undefined }])
    unmount()

    renderIn(
      'en',
      <PublishRightCard
        detail={noEmail(detail({ mayPublish: true, reason: null, publishedBots: 0 }))}
        canManage
        onChanged={changed}
      />
    )
    press('Take the right to publish')
    expect(screen.getByText(new RegExp(`Take the right to publish from ${USER}`))).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Abuse' } })
    press('Take it now')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    press('Cancel')
    expect(screen.getByRole('button', { name: 'Take the right to publish' })).toBeInTheDocument()
  })

  it('opens at one bot when a notice links it by its id (I-208)', async () => {
    const id = '11111111-1111-4111-8111-111111111111'
    mockPost.mockClear()
    renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({ search: id }) }))

    expect(mockPost).toHaveBeenCalledWith('/admin/bots-library/search', { body: { search: id } })
    expect(screen.getByLabelText(/Search by a bot/)).toHaveValue(id)
  })

  it('ignores a search of the link that is not an id (I-208)', async () => {
    mockPost.mockClear()
    renderIn('en', await BotsLibraryPage({ params: page(), searchParams: Promise.resolve({ search: 'x' }) }))

    expect(mockPost).toHaveBeenCalledWith('/admin/bots-library/search', { body: {} })
    expect(screen.getByLabelText(/Search by a bot/)).toHaveValue('')
  })
})
