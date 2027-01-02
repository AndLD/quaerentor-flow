import { DATA_REQUEST_REASON, type Notification, NOTIFICATION_EVENT, notificationSchema } from '@quaerentor/contracts'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { NotificationBell } from '../../src/components/notifications/notification-bell'
import { TOAST_MS } from '../../src/components/notifications/notification-toasts'
import { AreaShell } from '../../src/components/shell/area-shell'
import type { Locale } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { MAX_TOASTS } from '../../src/lib/notifications/use-notifications'
import { AREA_PATH } from '../../src/lib/session/areas'
import { connections } from '../support/live-stub'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app', useRouter: () => ({ replace: jest.fn() }) }))

const SEARCH = 'POST /api/notifications/search'
const READ_ALL = 'POST /api/notifications/read-all'

let made = 0

const notification = (overrides: Partial<Notification> = {}): Notification => ({
  id: `018f0000-0000-7000-8000-${String(++made).padStart(12, '0')}`,
  kind: 'run.failed',
  params: { botName: 'Energy news' },
  at: '2026-12-20T10:00:00.000Z',
  readAt: null,
  ...overrides
})

const listOf =
  (items: Notification[], unread = items.length, next: object | null = null) =>
  (): Response =>
    json({ items, unread, next })

const bell = (name: string | RegExp = /^Notifications/): HTMLElement => screen.getByRole('button', { name })
const panel = (): HTMLElement => screen.getByRole('dialog')
const toasts = (): HTMLElement => screen.getByRole('log', { hidden: true })
const receive = (event: string, payload?: unknown): void => {
  act(() => {
    connections.at(-1)?.receive(event, payload)
  })
}

beforeEach(() => {
  connections.length = 0
})

describe('the bell', () => {
  it.each([
    ['en', 'Notifications, 2 unread', 'A run failed', 'Mark all read', 'Notifications', 'Unread: '],
    ['uk', 'Сповіщення, 2 непрочитані', 'Запуск не вдався', 'Позначити все прочитаним', 'Сповіщення', 'Непрочитане: ']
  ] as const)(
    'counts the unread, lists them and marks all read, in %s',
    async (locale: Locale, counted, failed, readAll, quiet, mark) => {
      const items = [notification(), notification()]
      let read = false
      const asked = stubApi({
        [SEARCH]: () =>
          listOf(read ? items.map((item) => ({ ...item, readAt: '2026-12-20T11:00:00.000Z' })) : items, read ? 0 : 2)(),
        [READ_ALL]: () => {
          read = true
          return json({ unread: 0 })
        }
      })
      renderIn(locale, <NotificationBell timeZone="UTC" />)

      expect(await screen.findByRole('button', { name: counted })).toHaveTextContent('2')
      fireEvent.click(bell(counted))

      expect(within(panel()).getAllByRole('listitem')).toHaveLength(2)
      expect(within(panel()).getAllByRole('listitem')[0]).toHaveTextContent(`${mark}${failed}Energy news`)

      fireEvent.click(within(panel()).getByRole('button', { name: readAll }))

      await waitFor(() => {
        expect(screen.getByRole('button', { name: quiet, hidden: true })).toBeInTheDocument()
      })
      expect(within(panel()).queryByRole('button', { name: readAll })).not.toBeInTheDocument()
      expect(within(panel()).getAllByRole('listitem')[0]).not.toHaveTextContent(mark)
      expect(asked.map(({ path }) => path)).toContain('/api/notifications/read-all')
    }
  )

  it.each([
    ['en', 'A post reached a channel only in part', '1 of 3 messages sent', 'Open the run to send the rest'],
    [
      'uk',
      'Пост дійшов до каналу лише частково',
      'Надіслано повідомлень: 1 з 3',
      'Відкрити запуск, щоб надіслати решту'
    ]
  ] as const)(
    'says how much of a post a channel got and why, with a link to the run, in %s',
    async (locale: Locale, title, counts, open) => {
      const params = {
        botName: 'Energy news',
        botId: 'b1',
        runId: 'r1',
        channel: '@energy',
        sent: 1,
        total: 3,
        reason: 'Forbidden: bot is not a member'
      }
      stubApi({ [SEARCH]: listOf([notification({ kind: 'post.partly_delivered', params })]) })
      renderIn(locale, <NotificationBell timeZone="UTC" />)
      await screen.findByRole('button', { name: /1/ })
      fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

      const item = within(panel()).getByRole('listitem')
      expect(item).toHaveTextContent(`${title}Energy news · @energy · ${counts} · Forbidden: bot is not a member`)
      expect(within(item).getByRole('link', { name: open })).toHaveAttribute('href', `/${locale}/app/bots/b1/runs/r1`)
    }
  )

  it.each([
    ['en', 'Waits for you to publish or discard it', 'Still waits for your review'],
    ['uk', 'Чекає, доки ви його не опублікуєте чи не відхилите', 'Усе ще чекає на вашу перевірку']
  ] as const)(
    'tells in %s that a post with no expiry has no end, and that it still waits when reminded (task 24.4)',
    async (locale, noEnd, still) => {
      const params = { botName: 'Energy news', botId: 'b1', runId: 'r1' }
      stubApi({
        [SEARCH]: listOf([
          notification({ kind: 'post.awaits_review', params }),
          notification({ kind: 'post.awaits_review', params: { ...params, reminder: 'true' } })
        ])
      })
      renderIn(locale, <NotificationBell timeZone="Europe/Kyiv" />)
      await screen.findByRole('button', { name: /2/ })
      fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

      const [first, second] = within(panel()).getAllByRole('listitem')
      expect(first).toHaveTextContent(noEnd)
      expect(second).toHaveTextContent(still)
      expect(first).not.toHaveTextContent(/Waits until|Чекає до/)
    }
  )

  it.each([
    ['en', 'Maintenance is announced', /From.*2026.*12:00 PM GMT\+2 · expected end.*2026.*2:30 PM GMT\+2/],
    ['uk', 'Оголошено технічні роботи', /З .*2026.*12:00.*GMT\+2 · очікуване завершення .*2026.*14:30.*GMT\+2/]
  ] as const)(
    'tells in %s when an announced maintenance starts and is expected to end, in the account’s zone (task 14.6)',
    async (locale, title, detail) => {
      const params = { startsAt: '2026-12-24T10:00:00.000Z', expectedEnd: '2026-12-24T12:30:00.000Z' }
      stubApi({ [SEARCH]: listOf([notification({ kind: 'service.maintenance_announced', params })]) })
      renderIn(locale, <NotificationBell timeZone="Europe/Kyiv" />)
      await screen.findByRole('button', { name: /1/ })
      fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

      const item = within(panel()).getByRole('listitem')
      expect(item).toHaveTextContent(title)
      expect(item).toHaveTextContent(detail)
    }
  )

  it.each([
    [
      'en',
      'account.terms_changed',
      'The terms, the privacy policy or the cookie notice changed',
      /Privacy policy · From.*Dec.*2026.*12:00 PM GMT\+2 · A section on Telegram is added/
    ],
    [
      'uk',
      'account.terms_changed',
      'Змінилися умови користування, політика приватності або сповіщення про cookie',
      /Політика приватності · З .*2026.*12:00.*GMT\+2 · Додали розділ про Telegram/
    ],
    [
      'en',
      'account.terms_change_cancelled',
      'A change of the terms, the privacy policy or the cookie notice is cancelled',
      'Privacy policy · A section on Telegram is added'
    ]
  ] as const)(
    'tells in %s a new version of a legal page (%s) with the page, its time and what changed in the person’s language (I-154)',
    async (locale, kind, title, detail) => {
      const params = {
        document: 'privacy',
        version: '2026-12-24',
        effectiveAt: '2026-12-24T10:00:00.000Z',
        uk: 'Додали розділ про Telegram',
        en: 'A section on Telegram is added'
      }
      stubApi({ [SEARCH]: listOf([notification({ kind, params })]) })
      renderIn(locale, <NotificationBell timeZone="Europe/Kyiv" />)
      await screen.findByRole('button', { name: /1/ })
      fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

      const item = within(panel()).getByRole('listitem')
      expect(item).toHaveTextContent(title)
      expect(item).toHaveTextContent(detail)
      if (kind === 'account.terms_change_cancelled') expect(item).not.toHaveTextContent('From')
    }
  )

  it.each([
    ['en', 'A post waits for your review', 'Open the post to review it'],
    ['uk', 'Допис чекає на вашу перевірку', 'Відкрити допис для перевірки']
  ] as const)(
    'tells in %s that a post waits, until when, and links to its page, with no text of it (task 24.3)',
    async (locale, title, open) => {
      const params = { botName: 'Energy news', botId: 'b1', runId: 'r1', until: '2026-12-23T10:00:00.000Z' }
      stubApi({ [SEARCH]: listOf([notification({ kind: 'post.awaits_review', params })]) })
      renderIn(locale, <NotificationBell timeZone="Europe/Kyiv" />)
      await screen.findByRole('button', { name: /1/ })
      fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

      const item = within(panel()).getByRole('listitem')
      expect(item).toHaveTextContent(title)
      expect(item).toHaveTextContent('Energy news')
      // The time it waits until, in the account's zone and named: 10:00 UTC is 12:00 in Kyiv (I-132)
      expect(item).toHaveTextContent(/2026.*12:00.*GMT\+2/)
      expect(within(item).getByRole('link', { name: open })).toHaveAttribute('href', `/${locale}/app/bots/b1/runs/r1`)
    }
  )

  it.each([
    ['en', 'Europe/Kyiv', /Dec 20, 2026, 12:00 PM GMT\+2/],
    ['en', 'Asia/Tokyo', /Dec 20, 2026, 7:00 PM GMT\+9/],
    ['uk', 'Europe/Kyiv', /20 груд\. 2026 р\., 12:00 GMT\+2/]
  ] as const)(
    "writes the time of a notification in the zone of the account, never the browser's, and names it, in %s for %s (I-132)",
    async (locale, timeZone, written) => {
      stubApi({ [SEARCH]: listOf([notification()]) })
      renderIn(locale, <NotificationBell timeZone={timeZone} />)
      await screen.findByRole('button', { name: /1/ })
      fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

      expect(within(within(panel()).getByRole('listitem')).getByText(written)).toBeInTheDocument()
    }
  )

  it('links a bot paused for want of a chat to its channels', async () => {
    const params = { botName: 'Energy news', botId: 'b1' }
    stubApi({ [SEARCH]: listOf([notification({ kind: 'bot.paused_no_chat', params })]) })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    await screen.findByRole('button', { name: /1/ })
    fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

    const item = within(panel()).getByRole('listitem')
    expect(item).toHaveTextContent('A bot is paused: its private chat was leftEnergy news')
    expect(within(item).getByRole('link', { name: 'Open the bot’s channels' })).toHaveAttribute(
      'href',
      '/en/app/bots/b1/channels'
    )
  })

  it('tells an answer and a status change of a report with the status, and links the page of the report, with no word of the answer (18.6)', async () => {
    const reportId = '00000000-0000-4000-8000-0000000000b1'
    stubApi({
      [SEARCH]: listOf([
        notification({ kind: 'account.problem_replied', params: { reportId, status: 'resolved' } }),
        notification({ kind: 'account.report_status', params: { reportId, status: 'wont_fix' } }),
        notification({ kind: 'account.problem_replied', params: { reportId } })
      ])
    })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    await screen.findByRole('button', { name: /3/ })
    fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

    const [answered, moved, plain] = within(panel()).getAllByRole('listitem')
    expect(answered).toHaveTextContent('There is a reply to your problemStatus: Resolved')
    expect(moved).toHaveTextContent('The status of your report changedStatus: Won’t fix')
    expect(plain).toHaveTextContent('There is a reply to your problem')
    expect(plain).not.toHaveTextContent('Status')
    for (const item of [answered, moved, plain]) {
      expect(within(item as HTMLElement).getByRole('link', { name: 'Open the report' })).toHaveAttribute(
        'href',
        `/en/app/reports/${reportId}`
      )
    }
  })

  it('leads the admins’ notice of an incident to its page and says its severity (18.6)', async () => {
    const incidentId = '00000000-0000-4000-8000-0000000000c1'
    stubApi({
      [SEARCH]: listOf([
        notification({ kind: 'admin.incident', params: { incidentId, source: 'stage', severity: 'critical' } })
      ])
    })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    await screen.findByRole('button', { name: /1/ })
    fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

    const item = within(panel()).getByRole('listitem')
    expect(item).toHaveTextContent('Severity: Critical')
    expect(within(item).getByRole('link', { name: 'Open the incident' })).toHaveAttribute(
      'href',
      `/en/admin/support/incidents/${incidentId}`
    )
  })

  it('tells a smaller plan with what it paused, and links the page where the user chooses what stays active (17.9)', async () => {
    const params = { toPlan: 'free', bots: 2, topics: 1, fixedItems: 3 }
    stubApi({ [SEARCH]: listOf([notification({ kind: 'account.plan_choice', params })]) })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    await screen.findByRole('button', { name: /1/ })
    fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

    const item = within(panel()).getByRole('listitem')
    expect(item).toHaveTextContent('Your plan became smaller: choose what stays active')
    expect(item).toHaveTextContent('Paused by the plan — bots: 2, topics: 1, fixed items: 3')
    expect(within(item).getByRole('link', { name: 'Choose what stays active' })).toHaveAttribute(
      'href',
      '/en/app/settings/plan-choice'
    )
  })

  it.each([
    ['en', 'A bot of yours is recommended in the bots library', 'Open the bot’s public page', '/en/bots-library/b1'],
    ['uk', 'Вашого бота рекомендовано в бібліотеці ботів', 'Відкрити публічну сторінку бота', '/uk/bots-library/b1'],
    ['ru', 'Ваш бот рекомендован в библиотеке ботов', 'Открыть публичную страницу бота', '/ru/bots-library/b1']
  ] as const)(
    'says in %s that a bot is recommended in the library, and links its public page (I-200)',
    async (locale, title, label, href) => {
      const params = { botName: 'Energy news', botId: 'b1' }
      stubApi({ [SEARCH]: listOf([notification({ kind: 'bot.library_promoted', params })]) })
      renderIn(locale, <NotificationBell timeZone="UTC" />)
      await screen.findByRole('button', { name: /1/ })
      fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

      const item = within(panel()).getByRole('listitem')
      expect(item).toHaveTextContent(`${title}Energy news`)
      expect(within(item).getByRole('link', { name: label })).toHaveAttribute('href', href)
    }
  )

  it.each([
    ['en', 'A bot of yours was chosen for the landing page', 'Open the landing page', '/en'],
    ['uk', 'Вашого бота обрано для головної сторінки', 'Відкрити головну сторінку', '/uk'],
    ['ru', 'Ваш бот выбран для главной страницы', 'Открыть главную страницу', '/ru']
  ] as const)(
    'says in %s that a bot was chosen for the landing page, and not that it stands there, and links the landing page (I-200)',
    async (locale, title, label, href) => {
      const params = { botName: 'Energy news', botId: 'b1' }
      stubApi({ [SEARCH]: listOf([notification({ kind: 'bot.library_on_landing', params })]) })
      renderIn(locale, <NotificationBell timeZone="UTC" />)
      await screen.findByRole('button', { name: /1/ })
      fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

      const item = within(panel()).getByRole('listitem')
      expect(item).toHaveTextContent(`${title}Energy news`)
      expect(within(item).getByRole('link', { name: label })).toHaveAttribute('href', href)
    }
  )

  it.each([
    [
      'en',
      'A bot that you promoted or put on the landing page was changed',
      'Open the bot in the admin’s bots library'
    ],
    [
      'uk',
      'Бота, якого ви рекомендували або обрали для головної сторінки, змінено',
      'Відкрити бота в бібліотеці ботів адмінки'
    ],
    [
      'ru',
      'Бот, которого вы рекомендовали или выбрали для главной страницы, изменён',
      'Открыть бота в библиотеке ботов админки'
    ]
  ] as const)(
    "says in %s that a bot of the places was changed, names it, and links it in the admin's bots library (I-208)",
    async (locale, title, label) => {
      const params = { botName: 'Energy news', botId: 'b1' }
      stubApi({ [SEARCH]: listOf([notification({ kind: 'admin.placed_bot_changed', params })]) })
      renderIn(locale, <NotificationBell timeZone="UTC" />)
      await screen.findByRole('button', { name: /1/ })
      fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)

      const item = within(panel()).getByRole('listitem')
      expect(item).toHaveTextContent(`${title}Energy news`)
      expect(within(item).getByRole('link', { name: label })).toHaveAttribute(
        'href',
        `/${locale}/admin/bots-library?search=b1`
      )
    }
  )

  it('shows at most 99 and says so', async () => {
    stubApi({ [SEARCH]: listOf([notification()], 150) })
    renderIn('en', <NotificationBell timeZone="UTC" />)

    expect(await screen.findByRole('button', { name: 'Notifications, 150 unread' })).toHaveTextContent('99+')
  })

  it('says that there are none', async () => {
    stubApi({ [SEARCH]: listOf([]) })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    fireEvent.click(bell())

    expect(await within(panel()).findByText('No notifications yet.')).toBeInTheDocument()
    expect(within(panel()).queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument()
  })

  it('reads the older ones after the newest', async () => {
    const newest = notification()
    const older = notification({ kind: 'post.published' })
    const cursor = { at: newest.at, id: newest.id }
    let page = 0
    const asked = stubApi({
      [SEARCH]: () => (page++ === 0 ? listOf([newest], 2, cursor)() : listOf([older], 2)())
    })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    fireEvent.click(bell())

    fireEvent.click(await within(panel()).findByRole('button', { name: 'Show older' }))

    await waitFor(() => {
      expect(within(panel()).getAllByRole('listitem')).toHaveLength(2)
    })
    expect(asked[1]?.body).toEqual({ after: cursor })
    expect(within(panel()).queryByRole('button', { name: 'Show older' })).not.toBeInTheDocument()
  })

  it('says that the list could not be read, and reads it again when asked', async () => {
    let working = false
    stubApi({ [SEARCH]: () => (working ? listOf([notification()])() : json({}, 500)) })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    fireEvent.click(bell())
    expect(await within(panel()).findByRole('alert')).toHaveTextContent('The notifications could not be read.')

    working = true
    fireEvent.click(within(panel()).getByRole('button', { name: 'Try again' }))

    expect(await within(panel()).findByRole('listitem')).toHaveTextContent('A run failed')
    expect(within(panel()).queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['refused', () => json({}, 500)],
    ['lost', () => Promise.reject(new TypeError('Failed to fetch'))]
  ])('keeps the unread when the marking is %s', async (_, answer) => {
    stubApi({ [SEARCH]: listOf([notification()]), [READ_ALL]: answer })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    fireEvent.click(bell())

    fireEvent.click(await within(panel()).findByRole('button', { name: 'Mark all read' }))

    expect(await within(panel()).findByRole('alert')).toBeInTheDocument()
    expect(within(panel()).getByRole('button', { name: 'Mark all read' })).toBeInTheDocument()
  })

  it('says that the service does not answer', async () => {
    stubApi({})
    renderIn('en', <NotificationBell timeZone="UTC" />)
    fireEvent.click(bell())

    expect(await within(panel()).findByRole('alert')).toBeInTheDocument()
  })

  it('takes the last answer, not one that comes late', async () => {
    let answerFirst: (response: Response) => void = () => undefined
    let question = 0
    stubApi({
      [SEARCH]: () =>
        question++ === 0
          ? new Promise<Response>((resolve) => {
              answerFirst = resolve
            })
          : listOf([notification()], 1)()
    })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    await waitFor(() => {
      expect(question).toBe(1)
    })
    receive('connect')
    await screen.findByRole('button', { name: 'Notifications, 1 unread' })

    await act(async () => {
      answerFirst(listOf([], 0)())
      await Promise.resolve()
    })

    expect(screen.getByRole('button', { name: 'Notifications, 1 unread' })).toBeInTheDocument()
  })
})

describe('the answers that come late', () => {
  it('say nothing of a failure that a later answer has passed', async () => {
    let failFirst: (error: Error) => void = () => undefined
    let question = 0
    stubApi({
      [SEARCH]: () =>
        question++ === 0
          ? new Promise<Response>((_, reject) => {
              failFirst = reject
            })
          : listOf([notification()])()
    })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    await waitFor(() => {
      expect(question).toBe(1)
    })
    receive('connect')
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }))

    await act(async () => {
      failFirst(new TypeError('Failed to fetch'))
      await Promise.resolve()
    })

    expect(within(panel()).queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('the live connection', () => {
  it('reads the list again when it connects, and closes with the page', async () => {
    const asked = stubApi({ [SEARCH]: listOf([]) })
    const { unmount } = renderIn('en', <NotificationBell timeZone="UTC" />)
    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })

    receive('connect')

    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })
    unmount()
    expect(connections.map(({ closed }) => closed)).toEqual([true])
  })

  it('shows a toast for a new one and counts it, until it is dismissed or its time passes', async () => {
    const items: Notification[] = []
    stubApi({ [SEARCH]: () => listOf(items)() })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    await waitFor(() => {
      expect(bell('Notifications')).toBeInTheDocument()
    })
    expect(toasts()).toBeEmptyDOMElement()

    const first = notification()
    items.push(first)
    receive(NOTIFICATION_EVENT.New, first)

    expect(toasts()).toHaveTextContent('A run failedEnergy news')
    expect(await screen.findByRole('button', { name: 'Notifications, 1 unread' })).toBeInTheDocument()
    fireEvent.click(within(toasts()).getByRole('button', { name: 'Dismiss the notification' }))
    expect(toasts()).toBeEmptyDOMElement()

    jest.useFakeTimers()
    receive(NOTIFICATION_EVENT.New, notification({ params: {} }))
    expect(toasts()).toHaveTextContent('A run failed')
    act(() => {
      jest.advanceTimersByTime(TOAST_MS)
    })
    expect(toasts()).toBeEmptyDOMElement()
    jest.useRealTimers()
  })

  it('keeps the newest toasts only', () => {
    stubApi({ [SEARCH]: listOf([]) })
    renderIn('en', <NotificationBell timeZone="UTC" />)

    for (let count = 0; count <= MAX_TOASTS; count++) {
      receive(NOTIFICATION_EVENT.New, notification({ params: { botName: `Bot ${String(count)}` } }))
    }

    expect(within(toasts()).getAllByRole('button')).toHaveLength(MAX_TOASTS)
    expect(toasts()).not.toHaveTextContent('Bot 0')
  })
})

describe('the words of a notification', () => {
  it.each(['en', 'uk'] as const)('has one for every kind, in %s', (locale) => {
    const kinds = messages[locale].Notifications.kinds as Record<string, Record<string, string>>
    for (const kind of notificationSchema.shape.kind.options) {
      const [group, event] = kind.split('.') as [string, string]
      expect([kind, kinds[group]?.[event]]).toEqual([kind, expect.any(String)])
    }
  })

  it.each([
    ['admin.free_tier_near_limit', { resource: 'database storage', percent: 84 }, 'сховище бази даних · 84%'],
    ['admin.free_tier_near_limit', { resource: "queue's memory", percent: 81 }, 'пам’ять черги · 81%'],
    ['admin.resource_near_limit', { resource: 'disk' }, 'disk'],
    ['admin.jobs_piling_up', { failed: 12 }, '12 невдалих завдань'],
    ['admin.runner_down', { group: 'default' }, 'default'],
    ['admin.service_check_failed', { name: 'Telegram bot' }, 'Telegram bot']
  ] as const)('names what %s is about', async (kind, params, detail) => {
    stubApi({ [SEARCH]: listOf([notification({ kind, params })]) })
    renderIn('uk', <NotificationBell timeZone="UTC" />)
    fireEvent.click(bell(/Сповіщення/))

    expect(await screen.findByText(detail)).toBeInTheDocument()
  })

  it('has the words of every reason of a blocked data request, in both languages (I-172)', () => {
    for (const locale of ['en', 'uk'] as const) {
      const reasons = messages[locale].Notifications.dataRequestReasons as Record<string, string>
      for (const reason of Object.values(DATA_REQUEST_REASON)) {
        expect([reason, reasons[reason.replaceAll('-', '_')]]).toEqual([reason, expect.any(String)])
      }
    }
  })

  it.each([
    [{ name: 'evil.example', reason: 'blocked-domain' }, 'evil.example · домен заблоковано'],
    [{ name: 'evil.example', reason: 'too-many-redirects' }, 'evil.example · забагато переадресацій'],
    [{ more: 3, day: '2026-12-23' }, 'Ще 3 домени заблоковано 2026-12-23']
  ] as const)('says a blocked data request in words: %j', async (params, detail) => {
    stubApi({ [SEARCH]: listOf([notification({ kind: 'admin.data_request_blocked', params })]) })
    renderIn('uk', <NotificationBell timeZone="UTC" />)
    fireEvent.click(bell(/Сповіщення/))

    expect(await screen.findByText(detail)).toBeInTheDocument()
  })

  it.each([
    ['en', 'A key or the bot of the service passes its check again'],
    ['uk', 'Ключ або бот сервісу знову проходить перевірку']
  ] as const)('says in %s which alarm has ended, with what it named', async (locale, title) => {
    stubApi({
      [SEARCH]: listOf([
        notification({ kind: 'admin.alarm_ended', params: { of: 'admin.service_check_failed', name: 'Telegram bot' } })
      ])
    })
    renderIn(locale, <NotificationBell timeZone="UTC" />)
    fireEvent.click(bell(locale === 'en' ? /Notifications/ : /Сповіщення/))

    expect(await screen.findByText(title)).toBeInTheDocument()
    expect(screen.getByText('Telegram bot')).toBeInTheDocument()
  })

  it.each([
    [
      'en',
      'run.cleared',
      { outcome: 'cleared', botName: 'News', messages: 4, items: 2, candidates: 5, unknown: 0 },
      'News · Cleared: 4 messages deleted from the channels, and the run is gone with 2 items and 5 candidates. Nothing is left.'
    ],
    [
      'en',
      'run.cleared',
      { outcome: 'message_kept', botName: 'News', messages: 0, reason: 'Bad Request: message can’t be deleted' },
      'News · Not cleared: a message of the post could not be deleted. The run and all it left stay. Ask again once the reason is gone. · Bad Request: message can’t be deleted'
    ],
    [
      'en',
      'post.resent',
      { outcome: 'sent_partly', sent: 1, missing: 2, channels: '@energy (2)', reason: 'Forbidden' },
      '1 message sent. Still missing: 2 messages in @energy (2). · Forbidden'
    ],
    ['en', 'post.resent', { outcome: 'whole' }, 'Nothing to send: the post is whole in every channel.'],
    [
      'en',
      'post.taken_down',
      { outcome: 'taken_down_partly', messages: 2, channels: '@second (2)', reason: 'the destination has no token' },
      'Taken down in part: 2 messages deleted. Still in the channels: @second (2). · the destination has no token'
    ],
    ['uk', 'post.taken_down', { outcome: 'taken_down', messages: 5 }, 'Вилучено: з каналів видалено 5 повідомлень.'],
    [
      'uk',
      'run.cleared',
      { outcome: 'running' },
      'Не очищено: запуск бота ще працює. Нічого не видалено. Запросіть ще раз, коли він завершиться.'
    ]
  ] as const)('tells in %s what came of a request to the runner: %s %j', async (locale, kind, params, detail) => {
    stubApi({ [SEARCH]: listOf([notification({ kind, params: { runId: 'r1', ...params } })]) })
    renderIn(locale, <NotificationBell timeZone="UTC" />)
    fireEvent.click(bell(locale === 'en' ? /Notifications/ : /Сповіщення/))

    expect(await screen.findByText(detail)).toBeInTheDocument()
  })

  it('has the words for the end of each alarm, in both languages', () => {
    for (const locale of ['en', 'uk'] as const) {
      const ended = messages[locale].Notifications.ended.admin as Record<string, string>
      expect(Object.keys(ended).sort()).toEqual(
        [
          'free_tier_near_limit',
          'incident',
          'jobs_piling_up',
          'runner_down',
          'service_check_failed',
          'service_key_near_cap',
          'service_key_spent',
          'user_cap_reached'
        ].sort()
      )
    }
  })

  it('titles the end of an alarm that it has no words for as an alarm that ended', async () => {
    stubApi({ [SEARCH]: listOf([notification({ kind: 'admin.alarm_ended', params: { of: 'admin.unknown' } })]) })
    renderIn('en', <NotificationBell timeZone="UTC" />)
    fireEvent.click(bell(/Notifications/))

    expect(await screen.findByText('An alarm of the service has ended')).toBeInTheDocument()
  })
})

describe('the header of an area', () => {
  it.each([AREA_PATH.Cabinet, AREA_PATH.Admin])('has the bell, in %s', (area) => {
    stubApi({ [SEARCH]: listOf([]) })
    renderIn(
      'en',
      <AreaShell area={area} account={{ email: 'ann@example.com', name: 'Ann Lee', avatarUrl: null, timeZone: 'UTC' }}>
        page
      </AreaShell>
    )

    expect(bell('Notifications')).toBeInTheDocument()
  })
})
