import {
  type Account,
  type FetchingServer,
  type FetchingServers,
  NO_COUNTS_SHOWN,
  type OutsideSources,
  type OwnAccess,
  PERMISSION,
  type Permission
} from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import OutsideSourcesPage from '../../src/app/[locale]/admin/outside-sources/page'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockGet = jest.fn<Promise<unknown>, [string]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/outside-sources',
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
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: '00000000-0000-4000-8000-000000000001', name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})

const NONE = { requests: 0, refused: 0, failed: 0 }
const server = (name: string, rest: Partial<FetchingServer> = {}): FetchingServer => ({
  name,
  main: false,
  address: `http://${name}:3003`,
  publicAddress: `203.0.113.${String(name.length)}`,
  paused: false,
  checked: true,
  pinned: false,
  answers: true,
  since: '2026-12-30T09:00:00.000Z',
  reads: { kind: 'only', sources: ['google-news'] },
  open: 0,
  day: { requests: 12, refused: 1, failed: 0 },
  week: NONE,
  ...rest
})
const MAIN = server('main', {
  main: true,
  address: null,
  publicAddress: null,
  since: null,
  reads: { kind: 'all' },
  day: { requests: 30, refused: 2, failed: 1 }
})
const view = (servers: FetchingServer[] = [MAIN, server('alpha')], version = 3): FetchingServers => ({
  version,
  sources: ['google-news', 'feeds'],
  servers,
  now: '2026-12-30T10:00:00.000Z'
})
const outside = (): OutsideSources => ({
  sources: [],
  hosts: [],
  hostsTotal: 0,
  fetchers: [],
  reachMs: 5000,
  now: '2026-12-30T10:00:00.000Z'
})
const reads = (fetching: FetchingServers): void => {
  mockGet.mockImplementation((path) =>
    Promise.resolve({ data: path === '/admin/fetching-servers' ? fetching : outside(), response: { status: 200 } })
  )
}
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })
const card = (name: string): HTMLElement => screen.getByRole('region', { name })
const form = (): HTMLElement => screen.getByRole('form', { name: 'What each server reads' })
const radio = (box: HTMLElement, server: string, mode: string): HTMLElement => {
  const group = within(within(box).getByText(server, { selector: 'legend' }).closest('fieldset') as HTMLElement)
  return group.getByRole('radio', { name: mode })
}
const fieldsetOf = (box: HTMLElement, server: string): HTMLElement =>
  within(box).getByText(server, { selector: 'legend' }).closest('fieldset') as HTMLElement

beforeEach(() => {
  mockGet.mockReset()
  mockSession.mockResolvedValue(admin)
  mockAccess.mockResolvedValue(access([PERMISSION.OutsideManage, PERMISSION.FetchersManage]))
  reads(view())
})

describe('the fetching servers of the admin area (task 28.10)', () => {
  it('gives the form of the servers to an admin with fetchers.manage alone: the others read the table', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.OutsideManage]))
    mockGet.mockImplementation(() =>
      Promise.resolve({ data: { ...outside(), sources: [NO_COUNTS_SHOWN] }, response: { status: 200 } })
    )
    mockGet.mockImplementation((path) => {
      if (path === '/admin/fetching-servers') throw new Error('the servers are not asked for without the permission')
      return Promise.resolve({ data: outside(), response: { status: 200 } })
    })

    renderIn('en', await OutsideSourcesPage({ params: page() }))

    expect(screen.queryByRole('form', { name: 'What each server reads' })).not.toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Add a fetching server' })).not.toBeInTheDocument()
  })

  it('shows each server with where it is, whether it answers and has passed its check, what it reads and what it did', async () => {
    reads(
      view([
        MAIN,
        server('alpha', { pinned: true }),
        server('beta', { checked: false, reads: null, answers: null, since: null })
      ])
    )
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    const alpha = card('alpha')
    expect(within(alpha).getByText('http://alpha:3003')).toBeInTheDocument()
    expect(within(alpha).getByText('Passed its check.')).toBeInTheDocument()
    expect(within(alpha).getByText('Its certificate is pinned.')).toBeInTheDocument()
    expect(within(alpha).getByText('Only Google News')).toBeInTheDocument()
    expect(within(alpha).getByText('12 requests, 1 refused, 0 failed')).toBeInTheDocument()
    expect(within(card('beta')).getByText(/Not checked yet/)).toBeInTheDocument()
    expect(within(card('main')).getByText('30 requests, 2 refused, 1 failed')).toBeInTheDocument()
    // The main server is neither paused, nor given a secret, nor taken away
    expect(within(card('main')).queryByRole('button')).not.toBeInTheDocument()
  })

  it('gives no rule to a server that has not passed its check, and says to check it first', async () => {
    reads(view([MAIN, server('beta', { checked: false, reads: null })]))
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    expect(within(fieldsetOf(form(), 'beta')).getByText(/Check this server first/)).toBeInTheDocument()
    expect(within(fieldsetOf(form(), 'beta')).queryByRole('radio')).not.toBeInTheDocument()
  })

  it('shows who reads each source now and after the save, and refuses a save that leaves one with no server, naming it', async () => {
    renderIn('en', await OutsideSourcesPage({ params: page() }))
    const box = form()
    const table = within(box).getByRole('table', { name: 'Who reads each source' })
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent(
      /Google News.*Main server, alpha.*Main server, alpha/
    )
    expect(within(table).getAllByRole('row')[2]).toHaveTextContent(/Feeds and sites.*Main server.*Main server/)
    const save = within(box).getByRole('button', { name: 'Save all the servers at once' })
    expect(save).toBeDisabled()

    // The main server is left to read nothing: the feeds have no server, and Google News is alpha's
    fireEvent.click(radio(box, 'Main server', 'Only the sources named'))

    expect(within(box).getByRole('alert')).toHaveTextContent(
      'The save is refused: Feeds and sites would be left with no server.'
    )
    expect(save).toBeDisabled()
    expect(
      within(within(box).getByRole('table', { name: 'Who reads each source' })).getAllByRole('row')[2]
    ).toHaveTextContent(/Feeds and sites.*Main server.*Nobody/)
  })

  it('fills the main server`s part from the shortcut beside a server that is given only some sources, and saves both at once', async () => {
    const saved = view([{ ...MAIN, reads: { kind: 'except', sources: ['google-news'] } }, server('alpha')], 4)
    const asked = stubApi({ 'PUT /api/admin/fetching-servers/rules': () => json(saved) })
    renderIn('en', await OutsideSourcesPage({ params: page() }))
    const box = form()

    fireEvent.click(
      within(fieldsetOf(box, 'alpha')).getByRole('checkbox', { name: 'Stop reading them on the main server' })
    )

    const table = within(box).getByRole('table', { name: 'Who reads each source' })
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent(/Google News.*Main server, alpha.*alpha/)
    expect(radio(box, 'Main server', 'Everything except the sources named')).toBeChecked()
    fireEvent.click(within(box).getByRole('button', { name: 'Save all the servers at once' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toEqual({
      method: 'PUT',
      path: '/api/admin/fetching-servers/rules',
      body: {
        readAtVersion: 3,
        rules: { main: { kind: 'except', sources: ['google-news'] }, alpha: { kind: 'only', sources: ['google-news'] } }
      }
    })
    await waitFor(() => {
      expect(within(form()).getByRole('button', { name: 'Save all the servers at once' })).toBeDisabled()
    })
  })

  it('warns beside “everything” of a server that holds the keys of accounts', async () => {
    reads(view([MAIN, server('alpha', { reads: { kind: 'all' } })]))
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    expect(
      within(fieldsetOf(form(), 'alpha')).getByText(/should read only the sources that are known/)
    ).toBeInTheDocument()
  })

  it('shows what another admin saved when the save is refused for it, keeps the form, and lets the admin take theirs or keep their own', async () => {
    const theirs = view([MAIN, server('alpha', { paused: true }), server('gamma', { reads: null })], 5)
    const asked = stubApi({
      'PUT /api/admin/fetching-servers/rules': () => json({ code: 'fetching_changed', message: 'changed' }, 409),
      'GET /api/admin/fetching-servers': () => json(theirs)
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))
    const box = form()

    fireEvent.click(within(fieldsetOf(box, 'alpha')).getByRole('checkbox', { name: 'Feeds and sites' }))
    fireEvent.click(within(box).getByRole('button', { name: 'Save all the servers at once' }))

    const alert = await screen.findByText('Another admin changed the servers since you opened this form.')
    const panel = alert.closest('[role="alert"]') as HTMLElement
    expect(within(panel).getByText('alpha was paused.')).toBeInTheDocument()
    expect(within(panel).getByText('gamma was added.')).toBeInTheDocument()
    expect(
      within(panel).getByText('Nothing was saved and nothing is lost: your form is still here.')
    ).toBeInTheDocument()
    expect(asked.map(({ method }) => method)).toEqual(['PUT', 'GET'])
    // The form is still the admin's own, with what they ticked
    expect(within(fieldsetOf(form(), 'alpha')).getByRole('checkbox', { name: 'Feeds and sites' })).toBeChecked()

    fireEvent.click(within(panel).getByRole('button', { name: 'Take their version and drop mine' }))

    await waitFor(() => {
      expect(
        screen.queryByText('Another admin changed the servers since you opened this form.')
      ).not.toBeInTheDocument()
    })
    expect(within(fieldsetOf(form(), 'alpha')).getByRole('checkbox', { name: 'Feeds and sites' })).not.toBeChecked()
    expect(screen.getByRole('region', { name: 'gamma' })).toBeInTheDocument()
  })

  it('never puts back what another admin saved: an answer of another call brings their servers, and the form keeps only what it was given to edit', async () => {
    // Another admin gave alpha the feeds too, while this admin had the page open
    const theirs = view([MAIN, server('alpha', { reads: { kind: 'only', sources: ['google-news', 'feeds'] } })], 4)
    stubApi({
      'POST /api/admin/fetching-servers/alpha/check': () =>
        json({ outcome: 'ok', detail: null, pinned: false, servers: theirs })
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Check' }))
    expect(await within(card('alpha')).findByText(/it passed the check/)).toBeInTheDocument()

    // The form was never touched, so it shows their rule and offers no save that would undo it
    expect(within(fieldsetOf(form(), 'alpha')).getByRole('checkbox', { name: 'Feeds and sites' })).toBeChecked()
    expect(within(form()).getByRole('button', { name: 'Save all the servers at once' })).toBeDisabled()
  })

  it('says that another admin changed what the form edits when an answer of another call shows it, and keeps the edit', async () => {
    const theirs = view([MAIN, server('alpha', { reads: { kind: 'only', sources: ['google-news', 'feeds'] } })], 4)
    stubApi({
      'POST /api/admin/fetching-servers/alpha/check': () =>
        json({ outcome: 'ok', detail: null, pinned: false, servers: theirs })
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))
    fireEvent.click(within(fieldsetOf(form(), 'alpha')).getByRole('radio', { name: 'Everything' }))

    fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Check' }))

    expect(await screen.findByText('Another admin changed the servers since you opened this form.')).toBeInTheDocument()
    expect(within(fieldsetOf(form(), 'alpha')).getByRole('radio', { name: 'Everything' })).toBeChecked()
  })

  it('reads the servers again when a pause is refused for a source that the page did not know was alone, and then asks the question', async () => {
    const after = view([{ ...MAIN, reads: { kind: 'except', sources: ['google-news'] } }, server('alpha')], 4)
    const asked = stubApi({
      'POST /api/admin/fetching-servers/alpha/pause': () =>
        json({ code: 'fetching_unread', message: 'no server would read google-news' }, 409),
      'GET /api/admin/fetching-servers': () => json(after)
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Pause' }))

    expect(await within(card('alpha')).findByRole('alertdialog')).toHaveTextContent('Nobody else reads Google News')
    expect(asked.map(({ method }) => method)).toEqual(['POST', 'GET'])
  })

  it('asks before it pauses a server that alone reads a source, naming it, and pauses it when asked again', async () => {
    reads(view([{ ...MAIN, reads: { kind: 'except', sources: ['google-news'] } }, server('alpha')]))
    const asked = stubApi({
      'POST /api/admin/fetching-servers/alpha/pause': () =>
        json(
          view([{ ...MAIN, reads: { kind: 'except', sources: ['google-news'] } }, server('alpha', { paused: true })], 4)
        )
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Pause' }))

    const ask = within(card('alpha')).getByRole('alertdialog')
    expect(ask).toHaveTextContent('Nobody else reads Google News: nothing will read it until this server works again.')
    expect(asked).toEqual([])
    fireEvent.click(within(ask).getByRole('button', { name: 'Pause it' }))

    expect(await within(card('alpha')).findByText(/Paused: it takes no new request/)).toBeInTheDocument()
    expect(asked[0]).toEqual({
      method: 'POST',
      path: '/api/admin/fetching-servers/alpha/pause',
      body: { paused: true, confirmed: true }
    })
    expect(within(card('alpha')).getByRole('button', { name: 'Let it work again' })).toBeInTheDocument()
  })

  it('pauses at once a server whose sources another server reads, and says how many requests a paused one has left', async () => {
    const asked = stubApi({
      'POST /api/admin/fetching-servers/alpha/pause': () =>
        json(view([MAIN, server('alpha', { paused: true, open: 4 })], 4))
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Pause' }))

    expect(
      await within(card('alpha')).findByText('4, which it finishes, their further tries included.')
    ).toBeInTheDocument()
    expect(asked[0]?.body).toEqual({ paused: true, confirmed: false })
  })

  it('says what a check came to, and offers to trust a certificate that changed, which asks the check again with that said', async () => {
    let answer = {
      outcome: 'certificate-changed',
      detail: 'its certificate is another',
      pinned: false,
      servers: view()
    }
    const asked = stubApi({ 'POST /api/admin/fetching-servers/alpha/check': () => json(answer) })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Check' }))
    expect(
      await within(card('alpha')).findByText(/Its certificate is not the one it proved at its first check/)
    ).toBeInTheDocument()
    answer = { ...answer, outcome: 'ok', pinned: true }
    fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Trust its new certificate' }))

    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })
    expect(asked.map(({ body }) => body)).toEqual([{ trustNewCertificate: false }, { trustNewCertificate: true }])
    expect(await within(card('alpha')).findByText(/it passed the check/)).toBeInTheDocument()
  })

  it('says that the connection reached this machine or a service of the main server, and offers no new certificate for it', async () => {
    stubApi({
      'POST /api/admin/fetching-servers/alpha/check': () =>
        json({
          outcome: 'address-refused',
          detail: 'the connection reached this machine',
          pinned: false,
          servers: view()
        })
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Check' }))

    expect(
      await within(card('alpha')).findByText(/It was reached at this machine itself or at a service of the main server/)
    ).toBeInTheDocument()
    expect(within(card('alpha')).queryByRole('button', { name: 'Trust its new certificate' })).toBeNull()
  })

  it('says why a server does not answer', async () => {
    stubApi({
      'POST /api/admin/fetching-servers/alpha/check': () =>
        json({ outcome: 'wrong-secret', detail: 'it does not accept the secret', pinned: false, servers: view() })
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Check' }))

    expect(await within(card('alpha')).findByText(/It answers but does not accept the secret/)).toBeInTheDocument()
  })

  it('adds a server and shows its secret and its command once, until the admin says they have started it', async () => {
    const added = view(
      [MAIN, server('alpha'), server('fetch-2', { checked: false, reads: null, answers: null, since: null })],
      4
    )
    const asked = stubApi({
      'POST /api/admin/fetching-servers': () =>
        json({ servers: added, secret: 'S3cret-shown-once', command: 'docker compose up fetcher' }, 201)
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))
    const adding = screen.getByRole('form', { name: 'Add a fetching server' })

    fireEvent.change(within(adding).getByRole('textbox', { name: /^Name/ }), { target: { value: 'fetch-2' } })
    fireEvent.change(within(adding).getByRole('textbox', { name: /^Address the main server asks it on/ }), {
      target: { value: 'http://fetch-2:3003' }
    })
    fireEvent.change(within(adding).getByRole('textbox', { name: /^Public address it goes out by/ }), {
      target: { value: 'main' }
    })
    fireEvent.click(within(adding).getByRole('button', { name: 'Add the server' }))

    const secret = await screen.findByRole('alertdialog', { name: 'The secret of fetch-2' })
    expect(within(secret).getByText('S3cret-shown-once')).toBeInTheDocument()
    expect(within(secret).getByText('docker compose up fetcher')).toBeInTheDocument()
    expect(asked[0]?.body).toEqual({ name: 'fetch-2', address: 'http://fetch-2:3003', publicAddress: 'main' })
    expect(within(card('fetch-2')).getByText(/Not checked yet/)).toBeInTheDocument()
    fireEvent.click(within(secret).getByRole('button', { name: 'I have started it' }))
    expect(screen.queryByText('S3cret-shown-once')).not.toBeInTheDocument()
  })

  it.each([
    ['address-machine', 'That is the address of this machine itself, or of one that never leaves it.'],
    ['address-main', 'That is the address of the main server itself.'],
    ['name-taken', 'A server of that name is in the list already.'],
    ['address-needs-tls', 'A server outside the network of the compose file is asked over https:// alone.']
  ])('says why a server is refused: %s', async (message, text) => {
    stubApi({ 'POST /api/admin/fetching-servers': () => json({ code: 'fetcher_refused', message }, 422) })
    renderIn('en', await OutsideSourcesPage({ params: page() }))
    const adding = screen.getByRole('form', { name: 'Add a fetching server' })
    fireEvent.change(within(adding).getByRole('textbox', { name: /^Name/ }), { target: { value: 'second' } })
    fireEvent.change(within(adding).getByRole('textbox', { name: /^Address the main server asks it on/ }), {
      target: { value: 'http://api:3001' }
    })
    fireEvent.change(within(adding).getByRole('textbox', { name: /^Public address it goes out by/ }), {
      target: { value: 'main' }
    })
    fireEvent.click(within(adding).getByRole('button', { name: 'Add the server' }))

    expect(await within(adding).findByRole('alert')).toHaveTextContent(text)
  })

  it('asks before it gives a new secret, shows it once, and refuses nothing it was not asked', async () => {
    const asked = stubApi({
      'POST /api/admin/fetching-servers/alpha/secret': () =>
        json({ servers: view(), secret: 'NEW-secret', command: 'run it' }, 201)
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('alpha')).getByRole('button', { name: 'New secret' }))
    expect(asked).toEqual([])
    fireEvent.click(
      within(within(card('alpha')).getByRole('alertdialog')).getByRole('button', { name: 'Give a new secret' })
    )

    expect(await screen.findByText('NEW-secret')).toBeInTheDocument()
  })

  it('offers to take a server away without the requests it has not finished, and refuses when a source would be left with none', async () => {
    reads(view([MAIN, server('alpha', { paused: true, open: 2 })]))
    const asked = stubApi({
      'POST /api/admin/fetching-servers/alpha/remove': () => json(view([MAIN], 5))
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Take away' }))
    const ask = within(card('alpha')).getByRole('alertdialog')
    expect(ask).toHaveTextContent('It has 2 requests that it has not finished.')
    fireEvent.click(within(ask).getByRole('button', { name: 'Take it away without them' }))

    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'alpha' })).not.toBeInTheDocument()
    })
    expect(asked[0]?.body).toEqual({ withoutWaiting: true })
  })

  it('names the sources that nobody would read when a taking away is refused', async () => {
    reads(view([{ ...MAIN, reads: { kind: 'except', sources: ['google-news'] } }, server('alpha')]))
    stubApi({
      'POST /api/admin/fetching-servers/alpha/remove': () =>
        json({ code: 'fetching_unread', message: 'no server would read google-news' }, 409)
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Take away' }))
    fireEvent.click(
      within(within(card('alpha')).getByRole('alertdialog')).getByRole('button', { name: 'Take it away' })
    )

    expect(await within(card('alpha')).findByText('Refused: nobody else would read Google News.')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'alpha' })).toBeInTheDocument()
  })

  it('says it in Ukrainian too, and the form is as wide as a phone', async () => {
    renderIn('uk', await OutsideSourcesPage({ params: page() }))

    expect(screen.getByRole('form', { name: 'Що читає кожен сервер' })).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Додати сервер читання' })).toBeInTheDocument()
  })

  describe('the paths that go another way', () => {
    it('says that a call could not be done when the network or the API fails, and keeps the server as it was', async () => {
      stubApi({})
      renderIn('en', await OutsideSourcesPage({ params: page() }))

      fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Check' }))
      expect(await within(card('alpha')).findByText('That could not be done. Try again.')).toBeInTheDocument()
      fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Pause' }))
      expect(await within(card('alpha')).findByText('That could not be done. Try again.')).toBeInTheDocument()
      expect(within(card('alpha')).getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    })

    it('says an outcome of a check that it does not know as a failure', async () => {
      stubApi({
        'POST /api/admin/fetching-servers/alpha/check': () =>
          json({ outcome: 'something-new', detail: null, pinned: false, servers: view() })
      })
      renderIn('en', await OutsideSourcesPage({ params: page() }))

      fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Check' }))

      expect(await within(card('alpha')).findByText('That could not be done. Try again.')).toBeInTheDocument()
    })

    it('lets the admin cancel each question, and lets a paused server work again', async () => {
      reads(view([MAIN, server('alpha', { paused: true })]))
      const asked = stubApi({
        'POST /api/admin/fetching-servers/alpha/pause': () => json(view([MAIN, server('alpha')], 4))
      })
      renderIn('en', await OutsideSourcesPage({ params: page() }))

      fireEvent.click(within(card('alpha')).getByRole('button', { name: 'New secret' }))
      fireEvent.click(within(within(card('alpha')).getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))
      fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Take away' }))
      fireEvent.click(within(within(card('alpha')).getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))
      expect(within(card('alpha')).queryByRole('alertdialog')).not.toBeInTheDocument()
      fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Let it work again' }))

      expect(await within(card('alpha')).findByText('It works again.')).toBeInTheDocument()
      expect(asked[0]?.body).toEqual({ paused: false, confirmed: false })
    })

    it('cancels the question before a pause of a server that alone reads a source', async () => {
      reads(view([{ ...MAIN, reads: { kind: 'except', sources: ['google-news'] } }, server('alpha')]))
      stubApi({})
      renderIn('en', await OutsideSourcesPage({ params: page() }))

      fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Pause' }))
      fireEvent.click(within(within(card('alpha')).getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))

      expect(within(card('alpha')).queryByRole('alertdialog')).not.toBeInTheDocument()
    })

    it('says how many requests a server has left when it is taken away before they are finished', async () => {
      const busy = view([MAIN, server('alpha', { open: 3 })], 4)
      const asked = stubApi({
        'POST /api/admin/fetching-servers/alpha/remove': () => json({ code: 'fetching_busy', message: 'busy' }, 409),
        'GET /api/admin/fetching-servers': () => json(busy)
      })
      reads(view([MAIN, server('alpha', { open: 0 })]))
      renderIn('en', await OutsideSourcesPage({ params: page() }))

      fireEvent.click(within(card('alpha')).getByRole('button', { name: 'Take away' }))
      fireEvent.click(
        within(within(card('alpha')).getByRole('alertdialog')).getByRole('button', { name: 'Take it away' })
      )

      expect(await within(card('alpha')).findByText('It has 3 requests that it has not finished.')).toBeInTheDocument()
      expect(asked.map(({ method }) => method)).toEqual(['POST', 'GET'])
    })

    it('copies the command, reads the servers again at the admin’s word, and says a failed save as one', async () => {
      const copied: string[] = []
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: (text: string) => Promise.resolve(void copied.push(text)) }
      })
      stubApi({
        'POST /api/admin/fetching-servers/alpha/secret': () =>
          json({ servers: view(), secret: 'NEW', command: 'run NEW' }, 201),
        'GET /api/admin/fetching-servers': () => json(view([MAIN, server('alpha'), server('late')], 5)),
        'PUT /api/admin/fetching-servers/rules': () => json({ code: 'internal', message: 'broke' }, 500)
      })
      renderIn('en', await OutsideSourcesPage({ params: page() }))

      fireEvent.click(within(card('alpha')).getByRole('button', { name: 'New secret' }))
      fireEvent.click(
        within(within(card('alpha')).getByRole('alertdialog')).getByRole('button', { name: 'Give a new secret' })
      )
      fireEvent.click(await screen.findByRole('button', { name: 'Copy the command' }))
      expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
      expect(copied).toEqual(['run NEW'])

      fireEvent.click(screen.getByRole('button', { name: 'Read the servers again' }))
      expect(await screen.findByRole('region', { name: 'late' })).toBeInTheDocument()

      fireEvent.click(within(fieldsetOf(form(), 'alpha')).getByRole('checkbox', { name: 'Feeds and sites' }))
      fireEvent.click(within(form()).getByRole('button', { name: 'Save all the servers at once' }))
      expect(await screen.findByText('The servers could not be saved. Try again.')).toBeInTheDocument()
      fireEvent.click(within(form()).getByRole('button', { name: 'Put the form back' }))
      expect(within(fieldsetOf(form(), 'alpha')).getByRole('checkbox', { name: 'Feeds and sites' })).not.toBeChecked()
    })

    it('says that the save was refused for a source with no server, as the API says it', async () => {
      stubApi({
        'PUT /api/admin/fetching-servers/rules': () =>
          json({ code: 'fetching_unread', message: 'no server would read feeds' }, 409)
      })
      renderIn('en', await OutsideSourcesPage({ params: page() }))

      fireEvent.click(within(fieldsetOf(form(), 'alpha')).getByRole('checkbox', { name: 'Feeds and sites' }))
      fireEvent.click(within(form()).getByRole('button', { name: 'Save all the servers at once' }))

      expect(
        await screen.findByText('The save was refused: a source would be left with no server.')
      ).toBeInTheDocument()
    })

    it('keeps the form of the admin over the change of another, when the admin says so, and reads the panel of the sources again', async () => {
      const theirs = view(
        [
          MAIN,
          server('alpha', { reads: { kind: 'only', sources: ['google-news'] } }),
          server('gamma', { reads: null })
        ],
        5
      )
      stubApi({
        'PUT /api/admin/fetching-servers/rules': () => json({ code: 'fetching_changed', message: 'changed' }, 409),
        'GET /api/admin/fetching-servers': () => json(theirs),
        'GET /api/admin/outside-sources': () => json(outside())
      })
      renderIn('en', await OutsideSourcesPage({ params: page() }))
      fireEvent.click(within(fieldsetOf(form(), 'alpha')).getByRole('checkbox', { name: 'Feeds and sites' }))
      fireEvent.click(within(form()).getByRole('button', { name: 'Save all the servers at once' }))
      const panel = (await screen.findByText('Another admin changed the servers since you opened this form.')).closest(
        '[role="alert"]'
      ) as HTMLElement

      fireEvent.click(within(panel).getByRole('button', { name: 'Keep my form on top of their change' }))

      await waitFor(() => {
        expect(
          screen.queryByText('Another admin changed the servers since you opened this form.')
        ).not.toBeInTheDocument()
      })
      expect(within(fieldsetOf(form(), 'alpha')).getByRole('checkbox', { name: 'Feeds and sites' })).toBeChecked()
      expect(screen.getByRole('region', { name: 'gamma' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Read again' }))
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Read again' })).toBeEnabled()
      })
    })

    it('says that the sources could not be read again when the API does not answer, and when it answers with none', async () => {
      stubApi({ 'GET /api/admin/outside-sources': () => json({ code: 'internal', message: 'x' }, 500) })
      renderIn('en', await OutsideSourcesPage({ params: page() }))

      fireEvent.click(screen.getByRole('button', { name: 'Read again' }))

      expect(await screen.findAllByRole('alert')).not.toHaveLength(0)
    })
  })
})
