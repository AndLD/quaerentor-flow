import type { AdminLibraryEntry, AdminLibraryList, Account, OwnAccess, Permission } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import LibraryPage from '../../src/app/[locale]/admin/library/page'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockPost = jest.fn<Promise<unknown>, [string, unknown]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ POST: (path: string, init: unknown) => mockPost(path, init) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/library',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ann = { id: 'a', email: 'admin@example.com', access: 'active', eraseAt: null, timeZone: 'Europe/Kyiv' } as Account
const ID = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: ID, name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const entry = (id: string, address: string, rest: Partial<AdminLibraryEntry> = {}): AdminLibraryEntry => ({
  id,
  kind: 'domain',
  address,
  name: address,
  visibility: 'pending',
  byUser: true,
  suggested: false,
  tags: null,
  feed: null,
  bots: 1,
  reviewedAt: null,
  createdAt: '2026-12-01T10:00:00.000Z',
  ...rest
})
const list = (entries: AdminLibraryEntry[], next: string | null = null): AdminLibraryList => ({ entries, next })
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })
const both = [PERMISSION.LibraryReview, PERMISSION.LibraryManage]

function readsAre(read: AdminLibraryList): void {
  mockPost.mockImplementation(() => Promise.resolve({ data: read, response: { status: 200 } }))
}

const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

beforeEach(() => {
  mockPost.mockReset()
  mockSession.mockResolvedValue(ann)
  mockAccess.mockResolvedValue(access(both))
  readsAre(list([entry(ID, 'news.example')]))
})

describe('the library page', () => {
  it('does not exist without library.manage or library.review', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.OutletsManage]))
    await expect(LibraryPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })

  it('leads an admin who may change the defaults to the starter sets of sources, and shows the line to none else (28.9)', async () => {
    mockAccess.mockResolvedValue(access([...both, PERMISSION.DefaultsManage]))
    renderIn('en', await LibraryPage({ params: page() }))

    expect(screen.getByRole('link', { name: 'Defaults' })).toHaveAttribute('href', '/en/admin/defaults#starter-sets')
    cleanup()

    mockAccess.mockResolvedValue(access(both))
    renderIn('en', await LibraryPage({ params: page() }))
    expect(screen.queryByRole('link', { name: 'Defaults' })).not.toBeInTheDocument()
  })

  it('asks for the entries that wait for the review first', async () => {
    renderIn('en', await LibraryPage({ params: page() }))
    expect(mockPost).toHaveBeenCalledWith('/admin/library/search', { body: { state: 'waiting' } })
    expect(screen.getByLabelText('State')).toHaveValue('waiting')
  })

  it('lists the entries with their standing, tags, use and the check of a feed, in the admin’s time zone', async () => {
    readsAre(
      list([
        entry(ID, 'news.example', {
          name: 'The news',
          tags: { topics: ['war', 'energy'], country: 'Ukraine', language: null, content: 'news' },
          bots: 3,
          suggested: true,
          visibility: 'approved'
        }),
        entry(OTHER, 'https://dead.example/rss', {
          kind: 'feed',
          byUser: false,
          feed: { state: 'dead', failedChecks: 3, checkedAt: '2026-12-01T23:30:00.000Z' }
        }),
        entry('00000000-0000-4000-8000-000000000003', 'https://new.example/rss', {
          kind: 'feed',
          feed: { state: 'answering', failedChecks: 0, checkedAt: null }
        })
      ])
    )
    renderIn('en', await LibraryPage({ params: page() }))

    expect(screen.getByRole('table', { name: 'The entries of the library' })).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Source',
      'State',
      'Tags',
      'Bots',
      'Actions'
    ])
    expect(screen.getByRole('rowheader', { name: /news\.example/ })).toBeInTheDocument()
    expect(screen.getByText('The news')).toBeInTheDocument()
    expect(screen.getByText('Topics: war, energy')).toBeInTheDocument()
    expect(screen.getByText('Country: Ukraine')).toBeInTheDocument()
    expect(screen.getByText('Content: news')).toBeInTheDocument()
    expect(screen.getByText('Suggested to every bot')).toBeInTheDocument()
    expect(screen.getByText(/3 checks missed in a row/)).toBeInTheDocument()
    // The time is written in the admin's zone: 23:30 UTC is the next day in Kyiv
    expect(screen.getByText(/read Dec 2, 2026/)).toBeInTheDocument()
    expect(screen.getByText('The feed is not read by the check yet')).toBeInTheDocument()
    expect(screen.getAllByText('No tags yet')).toHaveLength(2)
  })

  it('shows an admin who reviews the decision buttons only, and one who manages the edit only', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.LibraryReview]))
    renderIn('en', await LibraryPage({ params: page() }))
    expect(screen.getByRole('button', { name: 'Approve news.example' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reject news.example' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Edit/ })).not.toBeInTheDocument()
  })

  it('shows an admin who manages the edit and no decision, and no approve for an entry already approved', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.LibraryManage]))
    renderIn('en', await LibraryPage({ params: page() }))
    expect(screen.getByRole('button', { name: 'Edit news.example' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^(Approve|Reject)/ })).not.toBeInTheDocument()
  })

  it('offers each decision for the state the entry is not in', async () => {
    readsAre(
      list([
        entry(ID, 'approved.example', { visibility: 'approved' }),
        entry(OTHER, 'rejected.example', { visibility: 'rejected' })
      ])
    )
    renderIn('en', await LibraryPage({ params: page() }))
    expect(screen.queryByRole('button', { name: 'Approve approved.example' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reject approved.example' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve rejected.example' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reject rejected.example' })).not.toBeInTheDocument()
  })

  it('approves an entry and the row shows the answer, and tells what the API refused', async () => {
    let answer: () => Response = () => json(entry(ID, 'news.example', { visibility: 'approved', suggested: true }))
    const asked = stubApi({ [`PUT /api/admin/library/${ID}/review`]: () => answer() })
    renderIn('en', await LibraryPage({ params: page() }))

    press('Approve news.example')
    await screen.findByText('Suggested to every bot')
    expect(asked).toEqual([{ method: 'PUT', path: `/api/admin/library/${ID}/review`, body: { approved: true } }])
    expect(screen.queryByRole('button', { name: 'Approve news.example' })).not.toBeInTheDocument()

    answer = () => refusal('not_found', 404)
    press('Reject news.example')
    await screen.findByRole('alert')
    expect(asked[1]?.body).toEqual({ approved: false })
  })

  it('edits the name, the address and the tags, sending only what changed, and shows the saved entry', async () => {
    const saved = entry(ID, 'new.example', {
      name: 'The new news',
      tags: { topics: ['energy', 'war'], country: 'Ukraine', language: 'Ukrainian', content: 'news' }
    })
    const asked = stubApi({ [`PUT /api/admin/library/${ID}`]: () => json(saved) })
    renderIn('en', await LibraryPage({ params: page() }))

    press('Edit news.example')
    const form = within(screen.getByRole('form', { name: 'Edit news.example' }))
    fireEvent.change(form.getByLabelText('Name'), { target: { value: 'The new news' } })
    fireEvent.change(form.getByLabelText('Address'), { target: { value: 'new.example' } })
    fireEvent.change(form.getByLabelText('Topics'), { target: { value: 'energy, war,, ' } })
    fireEvent.change(form.getByLabelText('Country'), { target: { value: 'Ukraine' } })
    fireEvent.change(form.getByLabelText('Language'), { target: { value: 'Ukrainian' } })
    fireEvent.change(form.getByLabelText('Kind of content'), { target: { value: 'news' } })
    fireEvent.click(form.getByRole('button', { name: 'Save' }))

    await screen.findByText('Topics: energy, war')
    expect(asked).toEqual([
      {
        method: 'PUT',
        path: `/api/admin/library/${ID}`,
        body: {
          name: 'The new news',
          address: 'new.example',
          tags: { topics: ['energy', 'war'], country: 'Ukraine', language: 'Ukrainian', content: 'news' }
        }
      }
    ])
    expect(screen.getByRole('rowheader', { name: /new\.example/ })).toBeInTheDocument()
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
  })

  it('sends only the name when only the name changed, and closes the form when nothing did', async () => {
    const asked = stubApi({ [`PUT /api/admin/library/${ID}`]: () => json(entry(ID, 'news.example', { name: 'N' })) })
    renderIn('en', await LibraryPage({ params: page() }))

    press('Edit news.example')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
    expect(asked).toEqual([])

    press('Edit news.example')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'N' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('N')
    expect(asked.map(({ body }) => body)).toEqual([{ name: 'N' }])
  })

  it('has no address field for an outlet, and refuses more than five topics before it sends anything', async () => {
    readsAre(list([entry(ID, 'site.example', { kind: 'outlet' })]))
    const asked = stubApi({})
    renderIn('en', await LibraryPage({ params: page() }))

    press('Edit site.example')
    expect(screen.queryByLabelText('Address')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Topics'), { target: { value: 'a, b, c, d, e, f' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('This value cannot be used.')
    expect(asked).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
  })

  it('shows what the API refused of an edit, such as an address another entry has', async () => {
    stubApi({ [`PUT /api/admin/library/${ID}`]: () => refusal('version_conflict', 409) })
    renderIn('en', await LibraryPage({ params: page() }))
    press('Edit news.example')
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'taken.example' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('alert')
    expect(screen.getByRole('form')).toBeInTheDocument()
  })

  it('searches by a part of an address, a kind and a state, and shows more of the same search', async () => {
    readsAre(list([entry(ID, 'a.example')], ID))
    const asked = stubApi({
      'POST /api/admin/library/search': () => json(list([entry(OTHER, 'b.example')], null))
    })
    renderIn('en', await LibraryPage({ params: page() }))

    fireEvent.change(screen.getByLabelText('Part of an address or a name'), { target: { value: 'b.' } })
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'dead' } })
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'feed' } })
    fireEvent.submit(screen.getByRole('search'))
    await screen.findByRole('rowheader', { name: /b\.example/ })
    expect(asked[0]?.body).toEqual({ search: 'b.', kind: 'feed', state: 'dead' })
    expect(screen.queryByRole('rowheader', { name: /a\.example/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
  })

  it('shows more entries after the last, of the search the list answers and not of what is being typed', async () => {
    readsAre(list([entry(ID, 'a.example')], ID))
    const asked = stubApi({ 'POST /api/admin/library/search': () => json(list([entry(OTHER, 'b.example')])) })
    renderIn('en', await LibraryPage({ params: page() }))

    fireEvent.change(screen.getByLabelText('Part of an address or a name'), { target: { value: 'typed' } })
    press('Show more')
    await screen.findByRole('rowheader', { name: /b\.example/ })
    expect(asked[0]?.body).toEqual({ state: 'waiting', after: ID })
    expect(screen.getByRole('rowheader', { name: /a\.example/ })).toBeInTheDocument()
  })

  it('says that nothing matches, in Ukrainian too', async () => {
    readsAre(list([]))
    renderIn('uk', await LibraryPage({ params: page() }))
    expect(screen.getByText('Жоден запис бібліотеки не відповідає пошуку.')).toBeInTheDocument()
  })
})
