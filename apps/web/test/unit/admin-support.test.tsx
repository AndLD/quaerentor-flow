import {
  type Account,
  INCIDENT_SEVERITY,
  type OwnAccess,
  PERMISSION,
  REPORT_KIND,
  REPORT_STATUS,
  type SupportIncident,
  type SupportReport
} from '@quaerentor/contracts'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import SupportPage from '../../src/app/[locale]/admin/support/page'
import SupportReportPage from '../../src/app/[locale]/admin/support/reports/[reportId]/page'
import SupportIncidentPage from '../../src/app/[locale]/admin/support/incidents/[incidentId]/page'
import { SupportBoardPanel } from '../../src/components/admin/support/support-board-panel'
import { SupportCleanupCard } from '../../src/components/admin/support/support-cleanup-card'
import { SupportIncidentPanel } from '../../src/components/admin/support/support-incident-panel'
import { SupportReportPanel } from '../../src/components/admin/support/support-report-panel'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { sentryEventUrl } from '../../src/lib/admin/sentry-link'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockReport = jest.fn<Promise<SupportReport | null>, []>()
const mockIncident = jest.fn<Promise<SupportIncident | null>, []>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/errors/read-reporting', () => ({
  readReporting: () => Promise.resolve({ dsn: 'https://key@o42.ingest.de.sentry.io/7', version: 'test' })
}))
jest.mock('../../src/lib/admin/read-admin', () => ({
  ...jest.requireActual<object>('../../src/lib/admin/read-admin'),
  readSupportReports: () => Promise.resolve({ reports: [] }),
  readSupportIncidents: () => Promise.resolve({ incidents: [] }),
  readIncidentCleanup: () => Promise.resolve({ enabled: true, days: 90 }),
  readSupportReport: () => mockReport(),
  readSupportIncident: () => mockIncident()
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/support',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

type PermissionName = OwnAccess['permissions'][number]
const ZONE = 'Europe/Kyiv'
const USER = '00000000-0000-4000-8000-0000000000a1'
const REPORT_ID = '00000000-0000-4000-8000-0000000000b1'
const INCIDENT_ID = '00000000-0000-4000-8000-0000000000c1'
const BOT = '00000000-0000-4000-8000-0000000000d1'
const AT = '2027-01-02T10:00:00.000Z'
const ACCOUNT = { id: USER, email: 'ann@example.com', name: 'Ann' }

const report = (change: Partial<SupportReport> = {}): SupportReport => ({
  id: REPORT_ID,
  kind: REPORT_KIND.Problem,
  status: REPORT_STATUS.New,
  createdAt: AT,
  updatedAt: AT,
  title: 'The bot posts nothing',
  lastAuthor: 'user',
  account: ACCOUNT,
  page: '/app/bots',
  browser: 'Firefox on Linux',
  bot: { id: BOT, name: 'News' },
  runId: '00000000-0000-4000-8000-0000000000e1',
  closedAt: null,
  messages: [
    {
      id: 'm1',
      author: 'user',
      text: 'The bot posts nothing',
      createdAt: AT,
      pictures: [{ url: '/api/files/support/a.jpg' }]
    }
  ],
  ...change
})

const incident = (change: Partial<SupportIncident> = {}): SupportIncident => ({
  id: INCIDENT_ID,
  source: 'stage',
  kind: 'TypeError',
  place: 'search',
  status: 'open',
  severity: INCIDENT_SEVERITY.Medium,
  severityByHand: false,
  count: 3,
  firstAt: AT,
  lastAt: AT,
  closedAt: null,
  sentryIssue: 'abc123',
  users: 1,
  bots: 1,
  reach: [{ user: ACCOUNT, bot: { id: BOT, name: 'News' }, firstAt: AT, lastAt: AT }],
  ...change
})

const access = (...permissions: PermissionName[]): OwnAccess => ({ roles: [], permissions, secondFactor: true })
const ADMIN_ACCOUNT = {
  id: 'a',
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  timeZone: ZONE
} as Account
const params = <Extra extends object = object>(extra?: Extra): { params: Promise<{ locale: string } & Extra> } => ({
  params: Promise.resolve({ locale: 'en', ...extra } as { locale: string } & Extra)
})

describe('the board of support (task 18.4)', () => {
  beforeEach(() => {
    mockSession.mockResolvedValue(ADMIN_ACCOUNT)
    mockAccess.mockResolvedValue(access(PERMISSION.SupportView))
  })

  it('is in the menu for support.view and for support.manage, and for no other permission', () => {
    const page = adminPageAt('/support')
    expect(ADMIN_PAGES).toContain(page)
    expect(isOpenTo(page, [PERMISSION.SupportView])).toBe(true)
    expect(isOpenTo(page, [PERMISSION.SupportManage])).toBe(true)
    expect(isOpenTo(page, [PERMISSION.AuditView])).toBe(false)
  })

  it('is not found for an admin who holds neither permission, on the board and on both pages', async () => {
    mockAccess.mockResolvedValue(access(PERMISSION.AuditView))
    mockReport.mockResolvedValue(report())
    mockIncident.mockResolvedValue(incident())

    await expect(SupportPage(params())).rejects.toThrow('NOT_FOUND')
    await expect(SupportReportPage(params({ reportId: REPORT_ID }))).rejects.toThrow('NOT_FOUND')
    await expect(SupportIncidentPage(params({ incidentId: INCIDENT_ID }))).rejects.toThrow('NOT_FOUND')
  })

  it('is not found for a report or an incident that is not there', async () => {
    mockReport.mockResolvedValue(null)
    mockIncident.mockResolvedValue(null)

    await expect(SupportReportPage(params({ reportId: REPORT_ID }))).rejects.toThrow('NOT_FOUND')
    await expect(SupportIncidentPage(params({ incidentId: INCIDENT_ID }))).rejects.toThrow('NOT_FOUND')
  })

  it('draws the three pages for an admin who may read', async () => {
    mockReport.mockResolvedValue(report())
    mockIncident.mockResolvedValue(incident())

    renderIn('en', await SupportPage(params()))
    expect(screen.getByRole('heading', { level: 1, name: 'Support' })).toBeInTheDocument()
    expect(screen.getByTestId('reports-none')).toBeInTheDocument()
    expect(screen.getByTestId('cleanup-state')).toHaveTextContent('closed incident is deleted 90 days')
    // Read only: there is no form of the clean-up
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })

  it('lists the reports and the incidents as links to their pages, and asks the API for a filter', async () => {
    const asked = stubApi({
      'POST /api/admin/support/reports/search': () => json({ reports: [] }),
      'POST /api/admin/support/incidents/search': () => json({ incidents: [] })
    })
    renderIn(
      'en',
      <SupportBoardPanel
        timeZone={ZONE}
        reports={{
          reports: [
            {
              id: REPORT_ID,
              kind: 'problem',
              status: 'new',
              createdAt: AT,
              updatedAt: AT,
              title: 'The bot posts nothing',
              lastAuthor: 'user',
              account: ACCOUNT
            }
          ]
        }}
        incidents={{
          incidents: [
            {
              id: INCIDENT_ID,
              source: 'stage',
              kind: 'TypeError',
              place: 'search',
              status: 'open',
              severity: 'high',
              severityByHand: false,
              count: 3,
              firstAt: AT,
              lastAt: AT,
              closedAt: null,
              sentryIssue: null,
              users: 2,
              bots: 1
            }
          ]
        }}
      />
    )

    expect(within(screen.getByTestId('reports-list')).getByRole('link')).toHaveAttribute(
      'href',
      `/en/admin/support/reports/${REPORT_ID}`
    )
    expect(within(screen.getByTestId('incidents-list')).getByRole('link')).toHaveAttribute(
      'href',
      `/en/admin/support/incidents/${INCIDENT_ID}`
    )
    expect(screen.getByTestId('incidents-list')).toHaveTextContent('Seen: 3 · Users: 2 · Bots: 1')

    fireEvent.change(screen.getByLabelText('Status', { selector: '#report-status, [name="report-status"]' }), {
      target: { value: 'resolved' }
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'Show' })[0] as HTMLElement)
    await waitFor(() => {
      expect(screen.getByTestId('reports-none')).toBeInTheDocument()
    })
    fireEvent.change(screen.getByLabelText('Severity', { selector: '[name="incident-severity"]' }), {
      target: { value: 'critical' }
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'Show' })[1] as HTMLElement)
    await waitFor(() => {
      expect(screen.getByTestId('incidents-none')).toBeInTheDocument()
    })
    expect(asked).toEqual([
      { method: 'POST', path: '/api/admin/support/reports/search', body: { status: 'resolved' } },
      { method: 'POST', path: '/api/admin/support/incidents/search', body: { severity: 'critical' } }
    ])
  })

  it('shows a report with the account, its context and its conversation, and no form to a reader', () => {
    renderIn('en', <SupportReportPanel report={report()} canManage={false} timeZone={ZONE} />)

    expect(screen.getByTestId('report-account')).toHaveAttribute('href', `/en/admin/users/${USER}`)
    expect(screen.getByText('/app/bots')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'News' })).toHaveAttribute('href', '/en/admin/bots/' + BOT)
    expect(screen.getByText('The user')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send the answer' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save the status' })).not.toBeInTheDocument()
  })

  it('answers, and shows the answer in the conversation as the support’s', async () => {
    const answered = report({
      lastAuthor: 'admin',
      messages: [
        ...report().messages,
        { id: 'm2', author: 'admin', text: 'We are looking at it', createdAt: AT, pictures: [] }
      ]
    })
    const asked = stubApi({ [`POST /api/admin/support/reports/${REPORT_ID}/messages`]: () => json(answered, 201) })
    renderIn('en', <SupportReportPanel report={report()} canManage timeZone={ZONE} />)

    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'We are looking at it' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send the answer' }))

    expect(await screen.findByText('The support')).toBeInTheDocument()
    expect(screen.getByText('We are looking at it')).toBeInTheDocument()
    expect(asked).toEqual([
      {
        method: 'POST',
        path: `/api/admin/support/reports/${REPORT_ID}/messages`,
        body: { text: 'We are looking at it' }
      }
    ])
    expect(screen.getByLabelText('Your answer')).toHaveValue('')
  })

  it('sets the status with the answer, and shows it', async () => {
    const answered = report({ status: 'resolved', closedAt: AT, lastAuthor: 'admin' })
    const asked = stubApi({ [`POST /api/admin/support/reports/${REPORT_ID}/messages`]: () => json(answered, 201) })
    renderIn('en', <SupportReportPanel report={report()} canManage timeZone={ZONE} />)

    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'Fixed' } })
    fireEvent.change(screen.getByLabelText('Set the status with the answer'), { target: { value: 'resolved' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send the answer' }))

    await waitFor(() => {
      expect(screen.getByText(/^Closed /)).toBeInTheDocument()
    })
    expect(asked).toEqual([
      {
        method: 'POST',
        path: `/api/admin/support/reports/${REPORT_ID}/messages`,
        body: { text: 'Fixed', status: 'resolved' }
      }
    ])
    expect(screen.getByLabelText('Set the status with the answer')).toHaveValue('')
  })

  it('does not send an answer that looks like a key, and says so', () => {
    const asked = stubApi({})
    renderIn('en', <SupportReportPanel report={report()} canManage timeZone={ZONE} />)

    fireEvent.change(screen.getByLabelText('Your answer'), {
      target: { value: 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send the answer' }))

    expect(screen.getByRole('alert')).toHaveTextContent('looks like it holds a key or a token')
    expect(asked).toEqual([])
  })

  it('sets the status of a report', async () => {
    const asked = stubApi({
      [`PUT /api/admin/support/reports/${REPORT_ID}/status`]: () => json(report({ status: 'resolved', closedAt: AT }))
    })
    renderIn('en', <SupportReportPanel report={report()} canManage timeZone={ZONE} />)

    fireEvent.change(screen.getByLabelText('Status', { selector: '[name="status"]' }), {
      target: { value: 'resolved' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save the status' }))

    await waitFor(() => {
      expect(screen.getByText(/^Closed /)).toBeInTheDocument()
    })
    expect(asked).toEqual([
      { method: 'PUT', path: `/api/admin/support/reports/${REPORT_ID}/status`, body: { status: 'resolved' } }
    ])
  })

  it('shows an incident with its link to Sentry, its severity’s origin and who it hit', () => {
    renderIn(
      'en',
      <SupportIncidentPanel
        incident={incident()}
        sentryUrl="https://de.sentry.io/issues/?project=7&query=id%3Aabc123"
        canManage={false}
        timeZone={ZONE}
      />
    )

    expect(screen.getByTestId('incident-sentry')).toHaveAttribute('href', expect.stringContaining('id%3Aabc123'))
    expect(screen.getByTestId('incident-severity-origin')).toHaveTextContent('Set by the rules')
    expect(within(screen.getByTestId('incident-reach')).getByRole('link', { name: 'ann@example.com' })).toHaveAttribute(
      'href',
      `/en/admin/users/${USER}`
    )
    expect(screen.queryByRole('button', { name: 'Save the severity' })).not.toBeInTheDocument()
  })

  it('says when Sentry has no event, and when no user or bot is named', () => {
    renderIn(
      'en',
      <SupportIncidentPanel
        incident={incident({ sentryIssue: null, reach: [] })}
        sentryUrl={null}
        canManage={false}
        timeZone={ZONE}
      />
    )

    expect(screen.getByText('Sentry has no event for it.')).toBeInTheDocument()
    expect(screen.getByText('No user or bot is named.')).toBeInTheDocument()
  })

  it('sets the severity by hand', async () => {
    const asked = stubApi({
      [`PUT /api/admin/support/incidents/${INCIDENT_ID}/severity`]: () =>
        json(incident({ severity: 'critical', severityByHand: true }))
    })
    renderIn('en', <SupportIncidentPanel incident={incident()} sentryUrl={null} canManage timeZone={ZONE} />)

    fireEvent.change(screen.getByLabelText('Severity', { selector: '[name="severity"]' }), {
      target: { value: 'critical' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save the severity' }))

    await waitFor(() => {
      expect(screen.getByTestId('incident-severity-origin')).toHaveTextContent('Set by hand')
    })
    expect(asked).toEqual([
      { method: 'PUT', path: `/api/admin/support/incidents/${INCIDENT_ID}/severity`, body: { severity: 'critical' } }
    ])
  })

  it('switches the clean-up off and on again with its days, and refuses days that are none', async () => {
    const asked = stubApi({
      'PUT /api/admin/support/cleanup': () => json({ enabled: false, days: 30 })
    })
    renderIn('en', <SupportCleanupCard initial={{ enabled: true, days: 90 }} canManage />)

    fireEvent.click(screen.getByRole('switch'))
    fireEvent.change(screen.getByLabelText('Days after the end'), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(screen.getByTestId('cleanup-state')).toHaveTextContent('Clean-up is off: every incident is kept.')
    })
    expect(asked).toEqual([{ method: 'PUT', path: '/api/admin/support/cleanup', body: { enabled: false, days: 30 } }])
    expect(screen.getByText('Saved.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Days after the end'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Enter a whole number of days from 1 to 3650.')).toBeInTheDocument()
    expect(asked).toHaveLength(1)
  })

  it('finds the event of an incident in the project of the service’s Sentry address, and nowhere else', () => {
    expect(sentryEventUrl('https://key@o42.ingest.de.sentry.io/7', 'abc123')).toBe(
      'https://de.sentry.io/issues/?project=7&query=id%3Aabc123'
    )
    expect(sentryEventUrl('https://key@o42.ingest.de.sentry.io/7', null)).toBeNull()
    expect(sentryEventUrl(undefined, 'abc123')).toBeNull()
    expect(sentryEventUrl(null, 'abc123')).toBeNull()
    expect(sentryEventUrl('https://key@o42.ingest.us.sentry.io/7', 'abc123')).toBeNull()
  })

  it('leads the page of an incident to its event at Sentry', async () => {
    mockAccess.mockResolvedValue(access(PERMISSION.SupportManage))
    mockIncident.mockResolvedValue(incident())

    renderIn('en', await SupportIncidentPage(params({ incidentId: INCIDENT_ID })))

    expect(screen.getByTestId('incident-sentry')).toHaveAttribute(
      'href',
      'https://de.sentry.io/issues/?project=7&query=id%3Aabc123'
    )
    expect(screen.getByRole('button', { name: 'Save the severity' })).toBeInTheDocument()
  })

  it('draws the page of a report for an admin who may read, and for one who may change', async () => {
    mockReport.mockResolvedValue(report())

    renderIn('en', await SupportReportPage(params({ reportId: REPORT_ID })))
    expect(screen.getByTestId('report-account')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send the answer' })).not.toBeInTheDocument()
    cleanup()

    mockAccess.mockResolvedValue(access(PERMISSION.SupportManage))
    renderIn('en', await SupportReportPage(params({ reportId: REPORT_ID })))
    expect(screen.getByRole('button', { name: 'Send the answer' })).toBeInTheDocument()
  })

  it('draws a report that has no name, no bot and no run, and one that was closed', () => {
    renderIn(
      'en',
      <SupportReportPanel
        report={report({
          account: { id: USER, email: null, name: null },
          bot: null,
          runId: null,
          status: 'wont_fix',
          closedAt: AT,
          lastAuthor: 'admin'
        })}
        canManage={false}
        timeZone={ZONE}
      />
    )

    expect(screen.getByTestId('report-account')).toHaveTextContent(USER)
    expect(screen.queryByRole('link', { name: 'News' })).not.toBeInTheDocument()
    expect(screen.getByText(/^Closed /)).toBeInTheDocument()
  })

  it('draws an incident that was closed, with a user of no address and no bot', () => {
    renderIn(
      'en',
      <SupportIncidentPanel
        incident={incident({
          status: 'closed',
          closedAt: AT,
          severityByHand: true,
          reach: [{ user: { id: USER, email: null, name: null }, bot: null, firstAt: AT, lastAt: AT }]
        })}
        sentryUrl={null}
        canManage={false}
        timeZone={ZONE}
      />
    )

    expect(screen.getByText('Closed', { selector: 'dt' })).toBeInTheDocument()
    expect(within(screen.getByTestId('incident-reach')).getByRole('link', { name: USER })).toBeInTheDocument()
    expect(screen.getByText('no bot', { exact: false })).toBeInTheDocument()
    expect(screen.getByTestId('incident-severity-origin')).toHaveTextContent('Set by hand')
  })

  it('asks for a status and a kind together, and a status and a severity together', async () => {
    const asked = stubApi({
      'POST /api/admin/support/reports/search': () => json({ reports: [] }),
      'POST /api/admin/support/incidents/search': () => json({ incidents: [] })
    })
    renderIn('en', <SupportBoardPanel timeZone={ZONE} reports={{ reports: [] }} incidents={{ incidents: [] }} />)

    fireEvent.change(screen.getByLabelText('Status', { selector: '[name="report-status"]' }), {
      target: { value: 'new' }
    })
    fireEvent.change(screen.getByLabelText('Kind', { selector: '[name="report-kind"]' }), { target: { value: 'idea' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Show' })[0] as HTMLElement)
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Show' })).toHaveLength(2)
    })
    fireEvent.change(screen.getByLabelText('Status', { selector: '[name="incident-status"]' }), {
      target: { value: 'closed' }
    })
    fireEvent.change(screen.getByLabelText('Severity', { selector: '[name="incident-severity"]' }), {
      target: { value: 'low' }
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'Show' })[1] as HTMLElement)

    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })
    expect(asked[0]?.body).toEqual({ status: 'new', kind: 'idea' })
    expect(asked[1]?.body).toEqual({ status: 'closed', severity: 'low' })
  })

  it('lists a report the support wrote last, and one of no address', () => {
    renderIn(
      'en',
      <SupportBoardPanel
        timeZone={ZONE}
        reports={{
          reports: [
            {
              id: REPORT_ID,
              kind: 'idea',
              status: 'in_progress',
              createdAt: AT,
              updatedAt: AT,
              title: 'An idea',
              lastAuthor: 'admin',
              account: { id: USER, email: null, name: null }
            }
          ]
        }}
        incidents={{ incidents: [] }}
      />
    )

    expect(screen.getByTestId('reports-list')).toHaveTextContent('The support wrote last')
    expect(screen.getByTestId('reports-list')).toHaveTextContent(USER)
  })
})
