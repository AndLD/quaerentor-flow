import type { Account, EmailLogEntry, EmailLogList, OwnAccess } from '@quaerentor/contracts'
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

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ POST: (path: string) => mockPost(path) })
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

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  mockAccess.mockResolvedValue(access([PERMISSION.EmailsView]))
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
      expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2)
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
      expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4)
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
