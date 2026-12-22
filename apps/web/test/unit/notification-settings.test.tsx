import type { NotificationGroupSetting, NotificationSettings } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { NotificationSettingsForm } from '../../src/components/notifications/notification-settings'
import type { Locale } from '../../src/i18n/locales'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app', useRouter: () => ({ replace: jest.fn() }) }))

const PUT = 'PUT /api/notifications/settings'

// Telegram carries the setup reminder alone: the other events have no box in its column
const REMINDER = 'account.setup_reminder'
const event = (
  kind: string,
  on = true,
  locked = false,
  telegram = true
): NotificationSettings['groups'][number]['events'][number] =>
  ({ kind, locked, app: on, email: true, telegram: kind === REMINDER ? telegram : null }) as never

const settings = (account: boolean, emailsSent = true, reminder = true): NotificationSettings => ({
  emailsSent,
  groups: [
    {
      group: 'bots_and_runs',
      locked: false,
      app: true,
      email: true,
      telegram: null,
      events: [event('run.failed'), event('bot.paused')]
    },
    {
      group: 'account',
      locked: false,
      app: account,
      email: true,
      telegram: reminder,
      events: [
        event('account.limits_changed', account),
        event('account.blocked', true, true),
        event(REMINDER, account, false, reminder)
      ]
    },
    {
      group: 'security',
      locked: true,
      app: false,
      email: false,
      telegram: null,
      events: [event('security.new_device', true, true)]
    }
  ] as NotificationGroupSetting[]
})

describe('the settings of the notifications', () => {
  it.each([
    ['en', 'Notification settings', 'Bots and runs', 'Website', 'Always on'],
    ['uk', 'Налаштування сповіщень', 'Боти й запуски', 'Сайт', 'Завжди ввімкнено']
  ] as const)(
    'shows the groups with a box for each channel, and what cannot be switched off, in %s',
    (locale: Locale, _t, group, website, always) => {
      stubApi({})
      renderIn(locale, <NotificationSettingsForm initial={settings(true)} />)

      expect(screen.getByRole('heading', { name: group })).toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: `${group}: ${website}` })).toBeChecked()
      // The security group is wholly locked: no box, but the words
      expect(screen.getAllByText(always).length).toBeGreaterThanOrEqual(2)
      expect(screen.queryByRole('checkbox', { name: /^Security: Website/ })).not.toBeInTheDocument()
    }
  )

  it('sends a choice for a group, then shows what the API answers', async () => {
    const asked = stubApi({ [PUT]: () => json(settings(false)) })
    renderIn('en', <NotificationSettingsForm initial={settings(true)} />)

    fireEvent.click(screen.getByRole('checkbox', { name: 'Account: Website' }))

    await waitFor(() => {
      expect(screen.getByRole('checkbox', { name: 'Account: Website' })).not.toBeChecked()
    })
    expect(asked).toEqual([
      {
        method: 'PUT',
        path: '/api/notifications/settings',
        body: { scope: 'group', group: 'account', channel: 'app', enabled: false }
      }
    ])
    expect(screen.getByRole('checkbox', { name: 'Account: Email' })).toBeChecked()
  })

  it('shows a group with some events on as mixed, and sends a choice for one event', async () => {
    const mixed = settings(true)
    const asked = stubApi({ [PUT]: () => json(mixed) })
    const group = mixed.groups[0]
    if (group === undefined) throw new Error('no group')
    group.events = [event('run.failed', false), event('bot.paused')]
    renderIn('en', <NotificationSettingsForm initial={mixed} />)

    expect(screen.getByRole('checkbox', { name: 'Bots and runs: Website' })).toHaveAttribute('aria-checked', 'mixed')
    const row = screen.getByText('A run failed').closest('li')
    if (row === null) throw new Error('no row')
    fireEvent.click(within(row).getByRole('checkbox', { name: 'A run failed: Email' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toEqual({ scope: 'event', kind: 'run.failed', channel: 'email', enabled: false })
  })

  it('has no box to switch off an event that cannot be switched off', () => {
    stubApi({})
    renderIn('en', <NotificationSettingsForm initial={settings(true)} />)

    expect(screen.getByRole('checkbox', { name: 'Your account is blocked: Website' })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'A sign-in from a new device: Email' })).toBeDisabled()
  })

  it('says when the choice was refused', async () => {
    stubApi({ [PUT]: () => refusal('notification_locked') })
    renderIn('en', <NotificationSettingsForm initial={settings(true)} />)

    fireEvent.click(screen.getByRole('checkbox', { name: 'Account: Website' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This notification cannot be switched off.')
    expect(screen.getByRole('checkbox', { name: 'Account: Website' })).toBeChecked()
  })

  it('has a Telegram column for the setup reminder alone, which the website’s box does not rule', async () => {
    const asked = stubApi({ [PUT]: () => json(settings(true, true, false)) })
    renderIn('en', <NotificationSettingsForm initial={settings(false)} />)

    // The website's box of the account group is off, and the reminder's Telegram box is on of its own
    expect(screen.getByRole('checkbox', { name: 'Account: Website' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Account: Telegram' })).toBeChecked()
    expect(
      screen.getByRole('checkbox', { name: 'A reminder in Telegram to finish your setup: Telegram' })
    ).toBeChecked()
    // The other events, and the groups with none, have no box there
    expect(screen.queryByRole('checkbox', { name: 'A run failed: Telegram' })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Bots and runs: Telegram' })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Your account is blocked: Telegram' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: 'A reminder in Telegram to finish your setup: Telegram' }))

    await waitFor(() => {
      expect(
        screen.getByRole('checkbox', { name: 'A reminder in Telegram to finish your setup: Telegram' })
      ).not.toBeChecked()
    })
    expect(asked.map((request) => request.body)).toEqual([
      { scope: 'event', kind: 'account.setup_reminder', channel: 'telegram', enabled: false }
    ])
  })
})
