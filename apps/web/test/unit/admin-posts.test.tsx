import type {
  Account,
  AdminPost,
  AdminPostList,
  AdminPostStatistics,
  OwnAccess,
  Permission
} from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import PostsPage from '../../src/app/[locale]/admin/posts/page'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockPost = jest.fn<Promise<unknown>, [string]>()
const mockGet = jest.fn<Promise<unknown>, [string]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () =>
    Promise.resolve({ POST: (path: string) => mockPost(path), GET: (path: string) => mockGet(path) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/posts',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const BOT = '00000000-0000-4000-8000-0000000000b1'
const RUN = '00000000-0000-4000-8000-0000000000a1'
const OTHER = '00000000-0000-4000-8000-0000000000a2'
const ann = {
  id: BOT,
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  timeZone: 'Europe/Kyiv'
} as Account
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: BOT, name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const post = (runId: string, rest: Partial<AdminPost> = {}): AdminPost => ({
  runId,
  botId: BOT,
  botName: 'News',
  ownerEmail: 'ann@example.com',
  at: '2026-12-19T10:00:00.000Z',
  destinations: [{ destinationId: 'main', chat: '@news', state: 'delivered', error: null }],
  ...rest
})
const list = (posts: AdminPost[], next: AdminPostList['next'] = null): AdminPostList => ({ posts, next })
const counts = { found: 9, taken: 4, published: 2, rejected: 1, deleted: 1 }
const statistics = (channels: AdminPostStatistics['channels']): AdminPostStatistics => ({
  periods: { today: counts, last7Days: counts, last30Days: counts },
  channels
})
const sent = { published: 2, deleted: 1 }
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })

const reads = (
  first: AdminPostList,
  read = statistics([{ chat: '@news', today: sent, last7Days: sent, last30Days: sent }])
): void => {
  mockPost.mockResolvedValue({ data: first, response: { status: 200 } })
  mockGet.mockResolvedValue({ data: read, response: { status: 200 } })
}
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  mockAccess.mockResolvedValue(access([PERMISSION.PostsView, PERMISSION.PostsTakedown, PERMISSION.PostsResend]))
  reads(list([post(RUN)]))
})

describe('the posts page of the admin area', () => {
  it('does not exist without posts.view', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    await expect(PostsPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })

  it('shows the statistics by period and channel, and the posts with no button for a viewer', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.PostsView]))
    reads(
      list([
        post(RUN, {
          ownerEmail: null,
          destinations: [{ destinationId: 'main', chat: '@news', state: 'failed', error: 'no right to post' }]
        })
      ])
    )
    renderIn('en', await PostsPage({ params: page() }))

    expect(screen.getByText('News found')).toBeInTheDocument()
    expect(screen.getAllByText('published 2, deleted 1')).toHaveLength(3)
    expect(screen.getByText('no right to post')).toBeInTheDocument()
    // 10:00 UTC, in the admin's zone
    expect(screen.getAllByText('Dec 19, 2026, 12:00 PM GMT+2').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Take down|Send again/ })).not.toBeInTheDocument()
  })

  it('takes a post down only after a confirmation, sends one again, and tells a refusal', async () => {
    let resends = 0
    const requests = stubApi({
      [`POST /api/admin/bots/${BOT}/runs/${RUN}/take-down`]: () => json({ queued: true }),
      [`POST /api/admin/bots/${BOT}/runs/${RUN}/resend`]: () =>
        resends++ === 0 ? json({ queued: true }) : refusal('not_found', 404)
    })
    // In one channel and missing another: both actions are offered
    reads(
      list([
        post(RUN, {
          destinations: [
            { destinationId: 'main', chat: '@news', state: 'delivered', error: null },
            { destinationId: 'second', chat: '@more', state: 'failed', error: 'no right to post' }
          ]
        })
      ])
    )
    renderIn('en', await PostsPage({ params: page() }))

    press('Take down the post of News')
    expect(requests).toHaveLength(0)
    press('Confirm the take-down of the post of News')
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('The take-down is asked for.')
    })
    press('Send again the post of News')
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('The resend is asked for.')
    })
    press('Send again the post of News')
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })
    expect(requests).toHaveLength(3)
  })

  it('offers only what the runner would do: a take-down of a post in a channel, a resend of one that misses a channel', async () => {
    reads(
      list([
        post(RUN),
        post(OTHER, {
          botName: 'Lost',
          destinations: [{ destinationId: 'main', chat: '@lost', state: 'failed', error: null }]
        })
      ])
    )
    renderIn('en', await PostsPage({ params: page() }))

    expect(screen.getByRole('button', { name: 'Take down the post of News' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send again the post of News' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send again the post of Lost' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Take down the post of Lost' })).not.toBeInTheDocument()
  })

  it('searches, shows the next page of the same search, and says when nothing is found', async () => {
    const pages = [
      list([post(RUN)], { at: '2026-12-19T10:00:00.000Z', runId: RUN }),
      list([post(OTHER, { botName: 'Older' })])
    ]
    let asked = 0
    const requests = stubApi({
      'POST /api/admin/posts/search': () => json(asked++ === 0 ? pages[0] : pages[1])
    })
    reads(list([]), statistics([]))
    renderIn('en', await PostsPage({ params: page() }))

    expect(screen.getByText('No post found.')).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'By channel' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Bot name, owner’s email or id'), { target: { value: 'news' } })
    press('Search')
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Show more' })).toBeInTheDocument()
    })
    press('Show more')
    await waitFor(() => {
      expect(screen.getByRole('cell', { name: 'Older' })).toBeInTheDocument()
    })
    expect(requests.map((request) => request.body)).toEqual([
      { search: 'news' },
      { search: 'news', after: { at: '2026-12-19T10:00:00.000Z', runId: RUN } }
    ])
  })
})
