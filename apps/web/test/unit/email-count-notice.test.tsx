import type { Notification } from '@quaerentor/contracts'
import { fireEvent, screen, within } from '@testing-library/react'
import { NotificationBell } from '../../src/components/notifications/notification-bell'
import type { Locale } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

jest.mock('next/navigation', () => ({ usePathname: () => '/en/admin', useRouter: () => ({ replace: jest.fn() }) }))

const LOCALES = ['en', 'uk', 'ru', 'fr', 'de', 'pl'] as const satisfies readonly Locale[]

const notification = (params: Notification['params']): Notification => ({
  id: '018f0000-0000-7000-8000-000000000001',
  kind: 'admin.emails_count_high',
  params,
  at: '2027-01-20T10:00:00.000Z',
  readAt: null
})

async function opened(locale: Locale, item: Notification): Promise<HTMLElement> {
  stubApi({ 'POST /api/notifications/search': () => json({ items: [item], unread: 1, next: null }) })
  renderIn(locale, <NotificationBell timeZone="Europe/Kyiv" />)
  await screen.findByRole('button', { name: /1/ })
  fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)
  return within(screen.getByRole('dialog')).getByRole('listitem')
}

describe('the warning of the month’s emails in the bell (I-253)', () => {
  it.each(LOCALES)('tells the count, the limit and the provider, in %s', async (locale) => {
    const item = await opened(
      locale,
      notification({ count: 3000, limit: 3000, provider: 'ses', month: '2027-01', estimate: 0.3 })
    )

    expect(item).toHaveTextContent(messages[locale].Notifications.kinds.admin.emails_count_high)
    expect(item.textContent).toMatch(/3\D?000/)
    expect(item).toHaveTextContent('ses')
  })

  it('says it with what it has when the parameters are missing', async () => {
    const item = await opened('en', notification({}))

    expect(item).toHaveTextContent('0 emails this month, the limit is 0')
  })
})
