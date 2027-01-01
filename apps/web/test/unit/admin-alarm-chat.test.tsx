import {
  ALARM_KIND_IDS,
  ALARM_KINDS,
  ALARM_SENDER,
  ALARM_SEVERITY,
  ALARM_SUBJECT,
  type Account,
  type AlarmSwitch,
  type OwnAccess,
  PERMISSION
} from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import AlarmChatPage from '../../src/app/[locale]/admin/alarm-chat/page'
import { AlarmChatPanel } from '../../src/components/admin/alarm-chat-panel'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockRead = jest.fn<Promise<{ switches: AlarmSwitch[] }>, []>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/admin/read-admin', () => ({
  ...jest.requireActual<object>('../../src/lib/admin/read-admin'),
  readAlarmSwitches: (): Promise<{ switches: AlarmSwitch[] }> => mockRead()
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/alarm-chat',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ZONE = 'Europe/Kyiv'
const ALL_ON: AlarmSwitch[] = ALARM_KIND_IDS.map((kind) => ({ kind, enabled: true, changedAt: null, changedBy: null }))
const with_ = (kind: string, change: Partial<AlarmSwitch>): AlarmSwitch[] =>
  ALL_ON.map((each) => (each.kind === kind ? { ...each, ...change } : each))
const row = (kind: string): HTMLElement => screen.getByTestId(`alarm-kind-${kind}`)
const switchOf = (kind: string): HTMLElement => within(row(kind)).getByRole('switch')
const put = (kind: string): string => `PUT /api/admin/alarm-switches/${kind}`

describe('the page of the alarm chat (I-245)', () => {
  it('is in the sidebar for alarms.manage and for no other permission', () => {
    const page = adminPageAt('/alarm-chat')
    expect(ADMIN_PAGES).toContain(page)
    expect(isOpenTo(page, [PERMISSION.AlarmsManage])).toBe(true)
    expect(isOpenTo(page, [PERMISSION.MaintenanceManage, PERMISSION.AuditView])).toBe(false)
  })

  it('shows every kind of the list, grouped by its subject, all on, with its words, its severity and its sender', () => {
    renderIn('en', <AlarmChatPanel initial={ALL_ON} timeZone={ZONE} />)

    expect(screen.getByTestId('alarm-chat-summary')).toHaveTextContent('Every kind is on')
    expect(screen.getAllByRole('switch')).toHaveLength(ALARM_KINDS.length)
    for (const switched of screen.getAllByRole('switch')) expect(switched).toBeChecked()
    for (const subject of Object.values(ALARM_SUBJECT)) {
      const group = screen.getByRole('region', { name: messages.en.AdminAlarmChat.subjects[subject] })
      const kinds = ALARM_KINDS.filter((kind) => kind.subject === subject)
      expect(within(group).getAllByRole('switch')).toHaveLength(kinds.length)
    }
    expect(within(row('runner_down')).getByText('A runner group has no runner')).toBeInTheDocument()
    expect(within(row('runner_down')).getByText('Red')).toBeInTheDocument()
    expect(within(row('runner_down')).getByText('Sent by the API')).toBeInTheDocument()
    expect(within(row('disk_full')).getByText("Sent by the server's scripts")).toBeInTheDocument()
    expect(within(row('site_not_answering')).getByText('Sent by the watch from outside (GitHub)')).toBeInTheDocument()
    expect(within(row('deployed')).getByText('No end message')).toBeInTheDocument()
    expect(within(row('disk_full')).getByText('Has a green end')).toBeInTheDocument()
    expect(screen.getByTestId('alarm-kind-runner_down-changed')).toHaveTextContent('Never changed')
  })

  it('switches a kind that is not red off at once, and says who changed it and when', async () => {
    const asked = stubApi({
      [put('waitlist_joined')]: () =>
        json({
          kind: 'waitlist_joined',
          enabled: false,
          changedAt: '2027-01-08T10:00:00.000Z',
          changedBy: 'ann@example.com'
        })
    })
    renderIn('en', <AlarmChatPanel initial={ALL_ON} timeZone={ZONE} />)

    fireEvent.click(switchOf('waitlist_joined'))

    await waitFor(() => {
      expect(switchOf('waitlist_joined')).not.toBeChecked()
    })
    expect(asked).toEqual([
      { method: 'PUT', path: '/api/admin/alarm-switches/waitlist_joined', body: { enabled: false } }
    ])
    expect(screen.getByTestId('alarm-kind-waitlist_joined-changed')).toHaveTextContent(
      /ann@example\.com, .*2027.*12:00 PM GMT\+2/
    )
    expect(screen.getByTestId('alarm-chat-summary')).toHaveTextContent('Kinds switched off: 1.')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('asks before a red kind is switched off, and says what the chat will not hear', async () => {
    const asked = stubApi({
      [put('runner_down')]: () =>
        json({ kind: 'runner_down', enabled: false, changedAt: '2027-01-08T10:00:00.000Z', changedBy: null })
    })
    renderIn('en', <AlarmChatPanel initial={ALL_ON} timeZone={ZONE} />)

    fireEvent.click(switchOf('runner_down'))

    const question = screen.getByRole('alertdialog', { name: 'Switch off “A runner group has no runner”?' })
    expect(question).toHaveTextContent('The runs of its bots wait for a runner; and when a runner is back.')
    expect(asked).toEqual([])
    expect(switchOf('runner_down')).toBeChecked()

    fireEvent.click(within(question).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(asked).toEqual([])

    fireEvent.click(switchOf('runner_down'))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Switch it off' }))

    await waitFor(() => {
      expect(switchOf('runner_down')).not.toBeChecked()
    })
    expect(asked).toEqual([{ method: 'PUT', path: '/api/admin/alarm-switches/runner_down', body: { enabled: false } }])
    expect(screen.getByTestId('alarm-kind-runner_down-changed')).toHaveTextContent(/an admin whose account is gone/)
  })

  it('switches a kind on again with no question, also a red one', async () => {
    const asked = stubApi({
      [put('runner_down')]: () =>
        json({
          kind: 'runner_down',
          enabled: true,
          changedAt: '2027-01-08T11:00:00.000Z',
          changedBy: 'bob@example.com'
        })
    })
    renderIn(
      'en',
      <AlarmChatPanel
        initial={with_('runner_down', {
          enabled: false,
          changedAt: '2027-01-08T10:00:00.000Z',
          changedBy: 'ann@example.com'
        })}
        timeZone={ZONE}
      />
    )
    expect(screen.getByTestId('alarm-chat-summary')).toHaveTextContent('Kinds switched off: 1.')
    expect(switchOf('runner_down')).not.toBeChecked()

    fireEvent.click(switchOf('runner_down'))

    await waitFor(() => {
      expect(switchOf('runner_down')).toBeChecked()
    })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(asked).toEqual([{ method: 'PUT', path: '/api/admin/alarm-switches/runner_down', body: { enabled: true } }])
    expect(screen.getByTestId('alarm-chat-summary')).toHaveTextContent('Every kind is on')
  })

  it('keeps the switch where it was and says so when the change is refused or does not go', async () => {
    stubApi({ [put('waitlist_joined')]: () => json({ code: 'internal', message: 'Refused' }, 500) })
    renderIn('en', <AlarmChatPanel initial={ALL_ON} timeZone={ZONE} />)

    fireEvent.click(switchOf('waitlist_joined'))

    await waitFor(() => {
      expect(within(row('waitlist_joined')).getByRole('alert')).toBeInTheDocument()
    })
    expect(switchOf('waitlist_joined')).toBeChecked()
    expect(screen.getByTestId('alarm-chat-summary')).toHaveTextContent('Every kind is on')
  })

  it('opens for an admin with the permission, with the switches the server read', async () => {
    mockSession.mockResolvedValue({
      id: 'a',
      email: 'admin@example.com',
      access: 'active',
      eraseAt: null,
      timeZone: 'Europe/Kyiv'
    } as Account)
    mockAccess.mockResolvedValue({ roles: [], permissions: [PERMISSION.AlarmsManage], secondFactor: true })
    mockRead.mockResolvedValue({
      switches: with_('disk_full', {
        enabled: false,
        changedAt: '2027-01-08T10:00:00.000Z',
        changedBy: 'ann@example.com'
      })
    })

    renderIn('en', await AlarmChatPage({ params: Promise.resolve({ locale: 'en' }) }))

    expect(screen.getByRole('heading', { level: 1, name: 'Alarm chat' })).toBeInTheDocument()
    expect(switchOf('disk_full')).not.toBeChecked()
    expect(switchOf('deployed')).toBeChecked()
  })

  it('does not exist for an admin without the permission', async () => {
    mockSession.mockResolvedValue({
      id: 'a',
      email: 'admin@example.com',
      access: 'active',
      eraseAt: null,
      timeZone: 'UTC'
    } as Account)
    mockAccess.mockResolvedValue({ roles: [], permissions: [PERMISSION.MaintenanceManage], secondFactor: true })

    await expect(AlarmChatPage({ params: Promise.resolve({ locale: 'en' }) })).rejects.toThrow('NOT_FOUND')
  })
})

describe('the words of the alarm chat page, in every language', () => {
  it.each([...LOCALES])('has the words of every kind, subject, sender and severity in %s', (locale) => {
    const words = messages[locale].AdminAlarmChat
    const nonEmpty = (text: unknown): boolean => typeof text === 'string' && text.trim() !== ''

    for (const kind of ALARM_KIND_IDS) {
      expect(nonEmpty(words.kinds[kind].name)).toBe(true)
      expect(nonEmpty(words.kinds[kind].tells)).toBe(true)
    }
    expect(Object.keys(words.kinds).sort()).toEqual([...ALARM_KIND_IDS].sort())
    for (const subject of Object.values(ALARM_SUBJECT)) expect(nonEmpty(words.subjects[subject])).toBe(true)
    for (const sender of Object.values(ALARM_SENDER)) expect(nonEmpty(words.senders[sender])).toBe(true)
    for (const severity of Object.values(ALARM_SEVERITY)) expect(nonEmpty(words.severities[severity])).toBe(true)
    expect(nonEmpty(messages[locale].Admin.alarmChat)).toBe(true)
    expect(nonEmpty(messages[locale].Admin.alarmChatPage.title)).toBe(true)
    expect(nonEmpty(messages[locale].Admin.alarmChatPage.lead)).toBe(true)
  })

  it('has no subject that is empty', () => {
    for (const subject of Object.values(ALARM_SUBJECT)) {
      expect(ALARM_KINDS.some((kind) => kind.subject === subject)).toBe(true)
    }
  })
})
