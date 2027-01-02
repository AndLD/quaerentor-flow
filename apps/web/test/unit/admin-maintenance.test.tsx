import {
  type Account,
  API_ERROR_CODE,
  MAINTENANCE_STATUS,
  type MaintenanceState,
  type OwnAccess,
  PERMISSION
} from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { renderToString } from 'react-dom/server'
import MaintenanceAdminPage from '../../src/app/[locale]/admin/maintenance/page'
import MaintenancePublicPage, { metadata } from '../../src/app/[locale]/(account)/maintenance/page'
import { MaintenanceEnd } from '../../src/components/site/maintenance-end'
import { messages } from '../../src/i18n/messages'
import { MaintenancePanel } from '../../src/components/admin/maintenance-panel'
import { MaintenanceCard } from '../../src/components/site/maintenance-card'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { zonedInputToIso } from '../../src/lib/time/zoned-input'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockState = jest.fn<Promise<MaintenanceState>, []>()
const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()

jest.mock('../../src/lib/site/maintenance', () => ({
  ...jest.requireActual<object>('../../src/lib/site/maintenance'),
  readMaintenance: (): Promise<MaintenanceState> => mockState()
}))
jest.mock('../../src/lib/admin/read-admin', () => ({
  readEmailSending: () =>
    Promise.resolve({
      alsoByEmail: false,
      reach: 3,
      sentThisMonth: 0,
      provider: 'ses',
      confirmAbove: 100,
      emailsSent: true
    })
}))
jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/maintenance',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const OFF: MaintenanceState = { status: MAINTENANCE_STATUS.Off, startsAt: null, expectedEnd: null }
const PUT = 'PUT /api/admin/maintenance'
const DELETE = 'DELETE /api/admin/maintenance'
const ZONE = 'Europe/Kyiv'

describe('the page of the maintenance mode in the admin area (task 14.6)', () => {
  it('is in the sidebar for maintenance.manage and for no other permission', () => {
    const page = adminPageAt('/maintenance')
    expect(ADMIN_PAGES).toContain(page)
    expect(isOpenTo(page, [PERMISSION.MaintenanceManage])).toBe(true)
    expect(isOpenTo(page, [PERMISSION.NoticesSend, PERMISSION.ContentManage])).toBe(false)
  })

  it('shows no maintenance and the form to start one', () => {
    renderIn('en', <MaintenancePanel initial={OFF} timeZone={ZONE} />)

    expect(screen.getByTestId('maintenance-status')).toHaveTextContent('No maintenance')
    expect(screen.getByRole('radio', { name: 'At once' })).toBeChecked()
    expect(screen.queryByLabelText('Starts at')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'End the maintenance' })).not.toBeInTheDocument()
  })

  it('asks before it starts at once, sends no time, and shows the maintenance that is on', async () => {
    const asked = stubApi({
      [PUT]: () =>
        json({ status: 'active', startsAt: '2026-12-24T10:00:00.000Z', expectedEnd: '2026-12-24T12:30:00.000Z' })
    })
    renderIn('en', <MaintenancePanel initial={OFF} timeZone={ZONE} />)

    fireEvent.change(screen.getByLabelText('Expected end (optional)'), { target: { value: '2026-12-24T14:30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Start now' }))
    expect(asked).toEqual([])
    const dialog = screen.getByRole('dialog', { name: 'Start the maintenance now?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Start the maintenance' }))

    await waitFor(() => {
      expect(screen.getByTestId('maintenance-status')).toHaveTextContent('On')
    })
    // 14:30 in Kyiv in December is 12:30 UTC
    expect(asked).toEqual([
      {
        method: 'PUT',
        path: '/api/admin/maintenance',
        body: { startsAt: null, expectedEnd: '2026-12-24T12:30:00.000Z' }
      }
    ])
    expect(screen.getByTestId('maintenance-expected-end')).toHaveTextContent(/2026.*2:30 PM GMT\+2/)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'End the maintenance' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start now' })).not.toBeInTheDocument()
  })

  it('sends the box "Also by email" of the form with the maintenance, filled in from the switch (I-253)', async () => {
    const asked = stubApi({
      [PUT]: () => json({ status: 'scheduled', startsAt: '2026-12-30T07:00:00.000Z', expectedEnd: null })
    })
    const sending = {
      alsoByEmail: true,
      reach: 20,
      sentThisMonth: 5,
      provider: 'ses',
      confirmAbove: 100,
      emailsSent: true
    }
    renderIn('en', <MaintenancePanel initial={OFF} timeZone={ZONE} sending={sending} />)

    fireEvent.click(screen.getByRole('radio', { name: 'At a time' }))
    fireEvent.change(screen.getByLabelText('Starts at'), { target: { value: '2026-12-30T09:00' } })
    expect(screen.getByRole('checkbox', { name: 'Also by email' })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Announce' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toMatchObject({ alsoByEmail: true })
  })

  it('holds the start back until more than a hundred emails are confirmed once more', () => {
    stubApi({})
    const sending = {
      alsoByEmail: true,
      reach: 500,
      sentThisMonth: 0,
      provider: 'ses',
      confirmAbove: 100,
      emailsSent: true
    }
    renderIn('en', <MaintenancePanel initial={OFF} timeZone={ZONE} sending={sending} />)

    expect(screen.getByRole('button', { name: 'Start now' })).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'I confirm that 500 emails may go out' }))
    expect(screen.getByRole('button', { name: 'Start now' })).toBeEnabled()
  })

  it('announces for a time without asking, reading the times on the clock of the admin’s account', async () => {
    const asked = stubApi({
      [PUT]: () => json({ status: 'scheduled', startsAt: '2026-12-30T07:00:00.000Z', expectedEnd: null })
    })
    renderIn('en', <MaintenancePanel initial={OFF} timeZone={ZONE} />)

    fireEvent.click(screen.getByRole('radio', { name: 'At a time' }))
    fireEvent.change(screen.getByLabelText('Starts at'), { target: { value: '2026-12-30T09:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Announce' }))

    await waitFor(() => {
      expect(screen.getByTestId('maintenance-status')).toHaveTextContent('Announced')
    })
    expect(asked[0]?.body).toEqual({ startsAt: '2026-12-30T07:00:00.000Z', expectedEnd: null })
    expect(screen.getByTestId('maintenance-starts')).toHaveTextContent(/2026.*9:00 AM GMT\+2/)
    expect(screen.getByTestId('maintenance-expected-end')).toHaveTextContent('No end time is told')
    expect(screen.getByRole('button', { name: 'Cancel the announcement' })).toBeInTheDocument()
  })

  it('asks for a time that is not one before it sends anything', () => {
    const asked = stubApi({})
    renderIn('en', <MaintenancePanel initial={OFF} timeZone={ZONE} />)

    fireEvent.click(screen.getByRole('radio', { name: 'At a time' }))
    fireEvent.click(screen.getByRole('button', { name: 'Announce' }))

    expect(screen.getByText('Enter a date and a time.')).toBeInTheDocument()
    expect(asked).toEqual([])
  })

  it('says what the API refused', async () => {
    stubApi({ [PUT]: () => refusal(API_ERROR_CODE.MaintenanceTimeRefused, 400) })
    renderIn('en', <MaintenancePanel initial={OFF} timeZone={ZONE} />)

    fireEvent.click(screen.getByRole('radio', { name: 'At a time' }))
    fireEvent.change(screen.getByLabelText('Starts at'), { target: { value: '2020-01-01T09:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Announce' }))

    expect(await screen.findByText(/The start must be ahead, within 60 days/)).toBeInTheDocument()
    expect(screen.getByTestId('maintenance-status')).toHaveTextContent('No maintenance')
  })

  it('ends the maintenance that is on after asking, and shows the form again', async () => {
    const asked = stubApi({ [DELETE]: () => json(OFF) })
    renderIn(
      'en',
      <MaintenancePanel initial={{ ...OFF, status: 'active', startsAt: '2026-12-24T10:00:00.000Z' }} timeZone={ZONE} />
    )

    fireEvent.click(screen.getByRole('button', { name: 'End the maintenance' }))
    const dialog = screen.getByRole('dialog', { name: 'End the maintenance?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'End the maintenance' }))

    await waitFor(() => {
      expect(screen.getByTestId('maintenance-status')).toHaveTextContent('No maintenance')
    })
    expect(asked.map(({ method }) => method)).toEqual(['DELETE'])
    expect(screen.getByRole('button', { name: 'Start now' })).toBeInTheDocument()
  })

  it('cancels an announced maintenance, in Ukrainian too', async () => {
    stubApi({ [DELETE]: () => json(OFF) })
    renderIn(
      'uk',
      <MaintenancePanel
        initial={{ ...OFF, status: 'scheduled', startsAt: '2026-12-30T07:00:00.000Z' }}
        timeZone={ZONE}
      />
    )

    expect(screen.getByTestId('maintenance-status')).toHaveTextContent('Оголошено')
    fireEvent.click(screen.getByRole('button', { name: 'Скасувати оголошення' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Скасувати оголошення' }))

    await waitFor(() => {
      expect(screen.getByTestId('maintenance-status')).toHaveTextContent('Технічних робіт немає')
    })
  })
})

describe('the maintenance page (task 14.6)', () => {
  it.each([
    ['en', 'Maintenance in progress', 'We do not know yet when it ends.', 'Administrators: sign in'],
    ['uk', 'Тривають технічні роботи', 'Коли роботи завершаться, поки невідомо.', 'Адміністраторам: увійти']
  ] as const)(
    'says in %s that it is on, with no end when none was given, and links the admins to the sign-in',
    (locale, title, noEnd, admins) => {
      renderIn(locale, <MaintenanceCard active expectedEnd={null} />)

      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
      expect(screen.getByTestId('maintenance-no-end')).toHaveTextContent(noEnd)
      expect(screen.queryByTestId('maintenance-end')).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: admins })).toHaveAttribute('href', `/${locale}/sign-in?next=%2Fadmin`)
    }
  )

  it('says when it is expected to end, in the visitor’s own zone once the browser has it', async () => {
    renderIn('en', <MaintenanceCard active expectedEnd="2026-12-24T12:30:00.000Z" />)

    await waitFor(() => {
      expect(screen.getByTestId('maintenance-end')).toHaveTextContent(/^Expected to end around .*2026.*GMT/)
    })
    expect(screen.queryByTestId('maintenance-no-end')).not.toBeInTheDocument()
  })
})

describe('the maintenance page asked for with no maintenance on', () => {
  it('says there is none and links to the front page', () => {
    renderIn('en', <MaintenanceCard active={false} expectedEnd={null} />)

    expect(screen.getByRole('heading', { name: 'There is no maintenance now' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the front page' })).toHaveAttribute('href', '/en')
    expect(screen.queryByTestId('maintenance-no-end')).not.toBeInTheDocument()
  })
})

describe('a time on a clock of a zone', () => {
  it.each([
    ['2026-12-24T14:30', 'Europe/Kyiv', '2026-12-24T12:30:00.000Z'],
    ['2026-07-01T14:30', 'Europe/Kyiv', '2026-07-01T11:30:00.000Z'],
    ['2026-12-24T14:30', 'UTC', '2026-12-24T14:30:00.000Z'],
    ['2026-12-24T09:00', 'America/New_York', '2026-12-24T14:00:00.000Z'],
    ['2026-12-24T14:30', 'Asia/Kolkata', '2026-12-24T09:00:00.000Z']
  ])('%s in %s is %s', (value, zone, iso) => {
    expect(zonedInputToIso(value, zone)).toBe(iso)
  })

  it('is nothing for an empty or an unreadable value', () => {
    expect(zonedInputToIso('', ZONE)).toBeNull()
    expect(zonedInputToIso('tomorrow', ZONE)).toBeNull()
  })
})

describe('the maintenance page and the admin page, as pages (task 14.6)', () => {
  it('shows what the API says on the page of the visitors: on with its expected end', async () => {
    mockState.mockResolvedValue({
      status: 'active',
      startsAt: '2026-12-24T10:00:00.000Z',
      expectedEnd: '2026-12-24T12:30:00.000Z'
    })
    renderIn('en', await MaintenancePublicPage())
    await waitFor(() => {
      expect(screen.getByTestId('maintenance-end')).toBeInTheDocument()
    })
  })

  it('keeps the page out of the search engines', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false })
  })

  it('says there is none on the page of the visitors when the API says so', async () => {
    mockState.mockResolvedValue(OFF)
    renderIn('en', await MaintenancePublicPage())
    expect(screen.getByRole('heading', { name: 'There is no maintenance now' })).toBeInTheDocument()
  })

  it('opens the admin page to an admin with the permission, with the state the API tells, in the zone of their account', async () => {
    mockSession.mockResolvedValue({
      id: 'a',
      email: 'admin@example.com',
      access: 'active',
      eraseAt: null,
      timeZone: 'Europe/Kyiv'
    } as Account)
    mockAccess.mockResolvedValue({
      roles: [{ id: '00000000-0000-4000-8000-000000000001', name: 'ops' }],
      permissions: [PERMISSION.MaintenanceManage],
      secondFactor: true
    })
    mockState.mockResolvedValue({ status: 'scheduled', startsAt: '2026-12-30T07:00:00.000Z', expectedEnd: null })

    renderIn('en', await MaintenanceAdminPage({ params: Promise.resolve({ locale: 'en' }) }))

    expect(screen.getByRole('heading', { level: 1, name: 'Maintenance mode' })).toBeInTheDocument()
    expect(screen.getByTestId('maintenance-status')).toHaveTextContent('Announced')
    expect(screen.getByTestId('maintenance-starts')).toHaveTextContent(/9:00 AM GMT\+2/)
  })

  it('does not exist for an admin without the permission', async () => {
    mockSession.mockResolvedValue({
      id: 'a',
      email: 'admin@example.com',
      access: 'active',
      eraseAt: null,
      timeZone: 'UTC'
    } as Account)
    mockAccess.mockResolvedValue({ roles: [], permissions: [PERMISSION.ContentManage], secondFactor: true })
    await expect(MaintenanceAdminPage({ params: Promise.resolve({ locale: 'en' }) })).rejects.toThrow('NOT_FOUND')
  })
})

describe('the expected end as the server writes it, before the browser has its zone', () => {
  it('is in UTC, and says so', () => {
    const html = renderToString(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <MaintenanceEnd iso="2026-12-24T12:30:00.000Z" />
      </NextIntlClientProvider>
    )
    expect(html).toMatch(/Expected to end around .*2026.*12:30 PM UTC/)
  })
})

describe('the forms of the panel, left without a press', () => {
  it('goes back to the start at once, and closes the confirmations without sending anything', () => {
    const asked = stubApi({})
    renderIn('en', <MaintenancePanel initial={OFF} timeZone={ZONE} />)

    fireEvent.click(screen.getByRole('radio', { name: 'At a time' }))
    expect(screen.getByLabelText('Starts at')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'At once' }))
    expect(screen.queryByLabelText('Starts at')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Start now' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Back' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start now' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(asked).toEqual([])
  })

  it('closes the confirmation of an end without ending, and shows a refusal of the end inside it', async () => {
    stubApi({ [DELETE]: () => refusal(API_ERROR_CODE.MaintenanceNone, 409) })
    renderIn(
      'en',
      <MaintenancePanel initial={{ ...OFF, status: 'active', startsAt: '2026-12-24T10:00:00.000Z' }} timeZone={ZONE} />
    )

    fireEvent.click(screen.getByRole('button', { name: 'End the maintenance' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'End the maintenance' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'End the maintenance' }))
    expect(await screen.findByText('There is no maintenance to end or cancel.')).toBeInTheDocument()
  })
})

describe('a time on a clock that the calendar does not have', () => {
  it('is nothing', () => {
    expect(zonedInputToIso('2026-02-31T10:00', ZONE)).toBeNull()
    expect(zonedInputToIso('2026-13-01T10:00', ZONE)).toBeNull()
  })
})
