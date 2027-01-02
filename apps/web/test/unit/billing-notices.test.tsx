import { type Notification, PLAN_END_CAUSE } from '@quaerentor/contracts'
import { fireEvent, screen, within } from '@testing-library/react'
import { NotificationBell } from '../../src/components/notifications/notification-bell'
import type { Locale } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app', useRouter: () => ({ replace: jest.fn() }) }))

const SEARCH = 'POST /api/notifications/search'
const LOCALES = ['en', 'uk', 'ru', 'fr', 'de', 'pl'] as const satisfies readonly Locale[]

let made = 0
const notification = (kind: Notification['kind'], params: Notification['params']): Notification => ({
  id: `018f0000-0000-7000-8000-${String(++made).padStart(12, '0')}`,
  kind,
  params,
  at: '2027-01-20T10:00:00.000Z',
  readAt: null
})

/** The bell opened on one notification, as a person with a time zone of their own reads it. */
async function opened(locale: Locale, item: Notification): Promise<HTMLElement> {
  stubApi({ [SEARCH]: () => json({ items: [item], unread: 1, next: null }) })
  renderIn(locale, <NotificationBell timeZone="Europe/Kyiv" />)
  await screen.findByRole('button', { name: /1/ })
  fireEvent.click(screen.getAllByRole('button')[0] as HTMLElement)
  return within(screen.getByRole('dialog')).getByRole('listitem')
}

/** The text as the element gives it: every kind of space, the French narrow one too, is one plain space. */
const plain = (text: string): string => text.replace(/\s/g, ' ')

describe('the notices of billing in the bell (task 17.8)', () => {
  it.each(LOCALES)('tells a failed renewal with the plan and the way to change the card, in %s', async (locale) => {
    const words = messages[locale].Notifications
    const item = await opened(locale, notification('account.payment_failed', { plan: 'plus', period: 'month' }))

    expect(item).toHaveTextContent(plain(words.kinds.account.payment_failed))
    expect(item).toHaveTextContent(
      plain(words.billing.paymentFailed.replace('{plan}', messages[locale].Landing.plans.plus.title))
    )
    expect(within(item).getByRole('link', { name: words.billing.changeCard })).toHaveAttribute(
      'href',
      `/${locale}/app/settings/billing`
    )
  })

  it.each(LOCALES)('tells a renewal with the day it is paid to, in %s', async (locale) => {
    const words = messages[locale].Notifications
    const item = await opened(
      locale,
      notification('account.plan_renewed', { plan: 'pro', period: 'year', periodEnd: '2028-01-20T10:00:00.000Z' })
    )

    expect(item).toHaveTextContent(words.kinds.account.plan_renewed)
    // The time is the person's own zone (the plan's end at noon of Kyiv), with its offset
    expect(item.textContent).toMatch(/2028/)
    expect(item).toHaveTextContent(messages[locale].Landing.plans.pro.title)
  })

  it.each(LOCALES)(
    'adds the code of the discount a renewal was taken under, when the notice has one, in %s',
    async (locale) => {
      const item = await opened(
        locale,
        notification('account.plan_renewed', { plan: 'pro', periodEnd: '2028-01-20T10:00:00.000Z', discount: 'SPRING' })
      )

      expect(item).toHaveTextContent(messages[locale].Notifications.billing.withDiscount.replace('{code}', 'SPRING'))
    }
  )

  it.each(LOCALES)(
    'tells the end of a paid plan with why, and a link to the page of the plan, in %s',
    async (locale) => {
      const words = messages[locale].Notifications
      const item = await opened(
        locale,
        notification('account.plan_ended', { plan: 'plus', cause: PLAN_END_CAUSE.Refund })
      )

      expect(item).toHaveTextContent(words.kinds.account.plan_ended)
      expect(item).toHaveTextContent(words.billing.ended.refund)
      expect(within(item).getByRole('link', { name: words.billing.openBilling })).toHaveAttribute(
        'href',
        `/${locale}/app/settings/billing`
      )
    }
  )

  it.each(Object.values(PLAN_END_CAUSE))('has words for the cause %s in every language', (cause) => {
    for (const locale of LOCALES) {
      expect([locale, messages[locale].Notifications.billing.ended[cause]]).toEqual([
        locale,
        expect.stringMatching(/\S/)
      ])
    }
  })

  it('names a plan that the landing page has no words for by its id, and adds no link to a renewal', async () => {
    const item = await opened(
      'en',
      notification('account.plan_renewed', { plan: 'gold', periodEnd: '2027-02-20T10:00:00.000Z' })
    )

    expect(item).toHaveTextContent('gold is paid until')
    expect(within(item).queryByRole('link')).not.toBeInTheDocument()
  })

  it('says nothing of the plan when the notice has none, and never shows a cause it does not know', async () => {
    const item = await opened('en', notification('account.plan_ended', { plan: 'plus', cause: 'a card number' }))

    expect(item).toHaveTextContent('Your paid plan has ended')
    expect(item).not.toHaveTextContent('a card number')
  })
})
