import type { Account, EmailCount, EmailKinds, EmailLogEntry, EmailLogList, OwnAccess } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import EmailsPage from '../../src/app/[locale]/admin/emails/page'
import UnsubscribePage from '../../src/app/[locale]/(account)/unsubscribe/page'
import { NotificationSettingsForm } from '../../src/components/notifications/notification-settings'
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
  usePathname: () => '/en/admin/emails',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const USER = '00000000-0000-4000-8000-0000000000b1'
const ann = {
  id: USER,
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  // A zone that is not UTC, by the old name a browser may still give: every time and date is written in it (I-132)
  timeZone: 'Europe/Kiev'
} as Account
const access = (permissions: string[]): OwnAccess =>
  ({ roles: [{ id: USER, name: 'keepers' }], permissions, secondFactor: true }) as OwnAccess
const entry = (id: number, rest: Partial<EmailLogEntry> = {}): EmailLogEntry => ({
  id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
  at: '2026-12-21T10:00:00.000Z',
  userId: USER,
  template: 'run.failed',
  status: 'sent',
  detail: null,
  ...rest
})
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })
const SEARCH = 'POST /api/admin/emails/search'

const COUNT: EmailCount = {
  provider: 'ses',
  emailsSent: true,
  codesCounted: false,
  pricePer1000: 0.1,
  warnAt: 3000,
  months: [
    {
      month: '2027-01',
      provider: 'ses',
      sent: 2500,
      bounced: 20,
      complained: 1,
      estimate: 0.25,
      kinds: [
        { kind: 'run.failed', sent: 2000, bounced: 20, complained: 1 },
        { kind: 'service.notice', sent: 500, bounced: 0, complained: 0 }
      ]
    },
    { month: '2026-12', provider: 'ses', sent: 10, bounced: 0, complained: 0, estimate: 0.001, kinds: [] }
  ]
}
const KINDS: EmailKinds = {
  emailsSent: true,
  groups: [
    { group: 'everyone', enabled: false, kinds: ['service.notice', 'service.maintenance_announced'] },
    { group: 'one', enabled: true, kinds: ['run.failed', 'bot-invitation'] },
    { group: 'always', enabled: null, kinds: ['security.password_changed', 'codes'] }
  ],
  settings: { pricePer1000: 0.1, warnAt: 3000, codesBySes: false }
}

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  mockAccess.mockResolvedValue(access([PERMISSION.EmailsView]))
  mockGet.mockImplementation((path: string) =>
    Promise.resolve({ data: path === '/admin/emails/kinds' ? KINDS : COUNT, response: { status: 200 } })
  )
})

describe('the emails of the admin area', () => {
  it('writes the time of an entry in the admin’s zone, to the second, and names the zone (I-132)', async () => {
    mockPost.mockResolvedValue({
      data: { entries: [entry(1, { at: '2026-12-21T22:30:15.000Z' })], next: null },
      response: { status: 200 }
    })
    renderIn('en', await EmailsPage({ params: page() }))

    expect(screen.getByText('Dec 22, 2026, 12:30:15 AM GMT+2')).toBeInTheDocument()
  })

  const first: EmailLogList = {
    entries: [entry(1), entry(2, { status: 'bounced', detail: 'Permanent General', userId: null })],
    next: { at: '2026-12-21T09:00:00.000Z', id: entry(2).id }
  }

  it('lists what the service sent and what became of it, with the way to the user and none to an erased account', async () => {
    mockPost.mockResolvedValue({ data: first, response: { status: 200 } })
    renderIn('en', await EmailsPage({ params: page() }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Emails')
    const rows = within(screen.getByRole('table', { name: 'Emails sent' })).getAllByRole('row')
    expect(rows).toHaveLength(3)
    expect(rows[1]).toHaveTextContent('run.failed')
    expect(rows[1]).toHaveTextContent('Sent')
    expect(within(rows[1] as HTMLElement).getByRole('link', { name: 'Open the user' })).toHaveAttribute(
      'href',
      `/en/admin/users/${USER}`
    )
    expect(rows[2]).toHaveTextContent('Erased account')
    expect(rows[2]).toHaveTextContent('Permanent General')
    expect(mockPost).toHaveBeenCalledWith('/admin/emails/search')
  })

  it('filters by a status, and shows older ones after the first page', async () => {
    mockPost.mockResolvedValue({ data: first, response: { status: 200 } })
    const asked = stubApi({
      [SEARCH]: () => json({ entries: [entry(3, { status: 'bounced' })], next: null })
    })
    renderIn('en', await EmailsPage({ params: page() }))

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'bounced' } })
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))

    await waitFor(() => {
      expect(within(screen.getByRole('table', { name: 'Emails sent' })).getAllByRole('row')).toHaveLength(2)
    })
    expect(asked[0]?.body).toEqual({ status: 'bounced' })
    expect(screen.queryByRole('button', { name: 'Show older' })).not.toBeInTheDocument()
  })

  it('shows older ones of the same filter, and says when it fails', async () => {
    mockPost.mockResolvedValue({ data: first, response: { status: 200 } })
    const answers = [json({ entries: [entry(4)], next: null }), refusal('permission_missing', 403)]
    const asked = stubApi({ [SEARCH]: () => answers.shift() ?? json({}) })
    renderIn('en', await EmailsPage({ params: page() }))

    fireEvent.click(screen.getByRole('button', { name: 'Show older' }))

    await waitFor(() => {
      expect(within(screen.getByRole('table', { name: 'Emails sent' })).getAllByRole('row')).toHaveLength(4)
    })
    expect(asked[0]?.body).toEqual({ after: first.next })
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('says that nothing was sent yet, and is closed to an admin without the permission', async () => {
    mockPost.mockResolvedValue({ data: { entries: [], next: null }, response: { status: 200 } })
    renderIn('en', await EmailsPage({ params: page() }))
    expect(screen.getByText('No emails sent yet.')).toBeInTheDocument()

    mockAccess.mockResolvedValue(access([PERMISSION.AuditView]))
    await expect(EmailsPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })
})

describe('the page of an email’s link that stops a group', () => {
  const token = 'some-token'

  it.each([
    ['en', 'Stop the emails', 'You will get no more emails of the group “Account”.'],
    ['uk', 'Припинити листи', 'Листів групи «Обліковий запис» більше не буде.']
  ] as const)('asks, then says what it stopped, in %s', async (locale, stop, done) => {
    const asked = stubApi({ 'POST /api/notifications/unsubscribe': () => json({ group: 'account' }) })
    renderIn(locale, await UnsubscribePage({ searchParams: Promise.resolve({ token }) }))

    fireEvent.click(screen.getByRole('button', { name: stop }))

    expect(await screen.findByRole('status')).toHaveTextContent(done)
    expect(asked).toEqual([{ method: 'POST', path: '/api/notifications/unsubscribe', body: { token } }])
  })

  it('says that a link that does not work does not, with a token that is refused or none at all', async () => {
    stubApi({ 'POST /api/notifications/unsubscribe': () => refusal('not_found', 404) })
    const { unmount } = renderIn('en', await UnsubscribePage({ searchParams: Promise.resolve({}) }))
    expect(screen.getByRole('alert')).toHaveTextContent('This link does not work')
    unmount()

    renderIn('en', await UnsubscribePage({ searchParams: Promise.resolve({ token }) }))
    fireEvent.click(screen.getByRole('button', { name: 'Stop the emails' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This link does not work')
  })
})

describe('the settings of the notifications while the service sends no emails', () => {
  it('say so, and say nothing of it once it does', () => {
    stubApi({})
    const { unmount } = renderIn('en', <NotificationSettingsForm initial={{ groups: [], emailsSent: false }} />)
    expect(screen.getByRole('note')).toHaveTextContent('Emails are not sent yet')
    unmount()

    renderIn('en', <NotificationSettingsForm initial={{ groups: [], emailsSent: true }} />)
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })
})

describe('the count of the month and the switches on the page of the emails (I-253)', () => {
  const empty = { data: { entries: [], next: null }, response: { status: 200 } }

  it('shows the count of the month by provider and kind, with the estimate, to an admin who may view', async () => {
    mockPost.mockResolvedValue(empty)
    renderIn('en', await EmailsPage({ params: page() }))

    expect(screen.getByRole('heading', { level: 2, name: 'The emails of the month' })).toBeInTheDocument()
    const months = within(screen.getByRole('table', { name: 'Emails by month and provider' })).getAllByRole('row')
    expect(months).toHaveLength(3)
    expect(months[1]).toHaveTextContent('2027-01')
    expect(months[1]).toHaveTextContent('2500')
    expect(months[1]).toHaveTextContent('$0.25')
    expect(months[2]).toHaveTextContent('$0.001')
    expect(screen.getByTestId('email-this-month')).toHaveTextContent('2,500 emails, about $0.25')
    expect(screen.getByTestId('email-price')).toHaveTextContent('$0.10 for 1,000 emails')
    expect(within(screen.getByRole('table', { name: 'Emails of the month by kind' })).getAllByRole('row')).toHaveLength(
      3
    )
    expect(screen.getByText(/Cognito’s own sender, which is free/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Which emails the service sends' })).not.toBeInTheDocument()
    expect(mockGet).not.toHaveBeenCalledWith('/admin/emails/kinds')
  })

  it('says that the codes are counted once the pool sends them through SES, and that nothing is counted while the service only logs', async () => {
    mockPost.mockResolvedValue(empty)
    mockGet.mockResolvedValue({
      data: { ...COUNT, emailsSent: false, codesCounted: true, months: [] },
      response: { status: 200 }
    })
    renderIn('en', await EmailsPage({ params: page() }))

    expect(screen.getByText(/counted from SES’s events/)).toBeInTheDocument()
    expect(screen.getByText(/so nothing is counted yet/)).toBeInTheDocument()
    expect(screen.getByText('No email has been counted yet.')).toBeInTheDocument()
    expect(screen.getByTestId('email-this-month')).toHaveTextContent('No email yet')
  })

  it('shows the switches and the kinds of each group to an admin who may manage, and only the part of each permission', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.EmailsManage]))
    renderIn('en', await EmailsPage({ params: page() }))

    expect(screen.getByRole('heading', { level: 2, name: 'Which emails the service sends' })).toBeInTheDocument()
    expect(within(screen.getByTestId('email-group-everyone')).getByRole('switch')).not.toBeChecked()
    expect(within(screen.getByTestId('email-group-one')).getByRole('switch')).toBeChecked()
    expect(within(screen.getByTestId('email-group-always')).queryByRole('switch')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('email-group-always')).getAllByText('Always sent')).toHaveLength(2)
    expect(screen.queryByRole('heading', { name: 'The emails of the month' })).not.toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Emails sent' })).not.toBeInTheDocument()
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('switches a group and keeps the answer, and says when it could not', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.EmailsManage]))
    const answers = [json({ group: 'everyone', enabled: true }), refusal('permission_missing', 403)]
    const asked = stubApi({ 'PUT /api/admin/emails/switches/everyone': () => answers.shift() ?? json({}) })
    renderIn('en', await EmailsPage({ params: page() }))
    const box = within(screen.getByTestId('email-group-everyone')).getByRole('switch')

    fireEvent.click(box)
    await waitFor(() => {
      expect(box).toBeChecked()
    })
    expect(asked[0]).toMatchObject({ body: { enabled: true } })
    fireEvent.click(box)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(box).toBeChecked()
  })

  it('saves the price and the warning, each as it was typed, and sends nothing when nothing changed', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.EmailsManage]))
    const asked = stubApi({
      'PUT /api/admin/emails/settings': () => json({ pricePer1000: 0.0875, warnAt: 500, codesBySes: false })
    })
    renderIn('en', await EmailsPage({ params: page() }))

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(asked).toEqual([])
    fireEvent.change(screen.getByLabelText('Price of 1,000 emails, in US dollars'), { target: { value: '0.0875' } })
    fireEvent.change(screen.getByLabelText('Warn the admins when a month passes'), { target: { value: '500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toEqual({ pricePer1000: 0.0875, warnAt: 500 })
  })

  it('sends only the setting that changed, and says which entry it cannot read', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.EmailsManage]))
    const asked = stubApi({
      'PUT /api/admin/emails/settings': () => json({ pricePer1000: 0.1, warnAt: 100, codesBySes: false })
    })
    renderIn('en', await EmailsPage({ params: page() }))

    fireEvent.change(screen.getByLabelText('Warn the admins when a month passes'), { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toEqual({ warnAt: 100 })

    fireEvent.change(screen.getByLabelText('Price of 1,000 emails, in US dollars'), { target: { value: 'cheap' } })
    fireEvent.change(screen.getByLabelText('Warn the admins when a month passes'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Enter a price of at most four decimals.')).toBeInTheDocument()
    expect(screen.getByText('Enter a whole number of at least 1.')).toBeInTheDocument()
    expect(asked).toHaveLength(1)
  })

  it('sets whether the pool sends the codes through SES with its own box', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.EmailsManage]))
    const asked = stubApi({
      'PUT /api/admin/emails/settings': () => json({ pricePer1000: 0.1, warnAt: 3000, codesBySes: true })
    })
    renderIn('en', await EmailsPage({ params: page() }))

    fireEvent.click(screen.getByRole('checkbox', { name: 'The user pool sends the codes through SES' }))

    await waitFor(() => {
      expect(asked[0]?.body).toEqual({ codesBySes: true })
    })
  })

  it('is closed to an admin with neither permission, and opens to one with either', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.NoticesSend]))
    await expect(EmailsPage({ params: page() })).rejects.toThrow('NOT_FOUND')
    mockAccess.mockResolvedValue(access([PERMISSION.EmailsManage]))
    await expect(EmailsPage({ params: page() })).resolves.toBeDefined()
  })
})

describe('the settings of a person when an admin stopped an email (I-253)', () => {
  const event = {
    kind: 'service.notice',
    locked: false,
    app: true,
    email: true,
    emailOff: true,
    telegram: null
  } as const

  it('say on the event that the service does not send it now, whatever the person chose', () => {
    stubApi({})
    renderIn(
      'en',
      <NotificationSettingsForm
        initial={{
          emailsSent: true,
          groups: [
            {
              group: 'service',
              locked: false,
              app: true,
              email: true,
              telegram: null,
              events: [event, { ...event, kind: 'service.digests_waiting', emailOff: false }]
            }
          ]
        }}
      />
    )

    expect(screen.getAllByText('The service does not send this email now, whatever you choose here.')).toHaveLength(1)
  })
})
