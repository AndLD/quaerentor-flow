import { expect, test } from '@playwright/test'
import type { Language } from './support/account'
import { noOverflow } from './support/bots'

// The stub pages of the plans and the checkout (task 14.7): the plans with their limits and, since 17.2, their prices, and a checkout that says
// that payments come later. The payments of phase 17 replace the checkout.

const TEXT = {
  uk: {
    plans: 'Плани',
    checkout: 'Оформлення',
    names: ['Безкоштовний', 'Плюс', 'Про', 'Зв’язатися з відділом продажів'],
    limits: { Боти: '1', 'Теми бота': '2', 'Запуски за 24 години': '2', 'Постійні матеріали бота': '0' },
    retention: ['Скільки днів зберігається допис', '14 днів'],
    choose: 'Обрати: Плюс',
    chosen: 'Ви обрали план «Плюс».',
    none: 'План ще не обрано.',
    later: 'Платежі ще не відкрито; вони з’являться пізніше.',
    seePlans: 'Дивитися плани',
    startFree: 'Почати безкоштовно',
    landingLink: 'Плани та їхні ліміти'
  },
  en: {
    plans: 'Plans',
    checkout: 'Checkout',
    names: ['Free', 'Plus', 'Pro', 'Contact sales'],
    limits: { Bots: '1', 'Topics of a bot': '2', 'Runs in 24 hours': '2', 'Fixed items of a bot': '0' },
    retention: ['Days a post is kept', '14 days'],
    choose: 'Choose Plus',
    chosen: 'You chose the plan Plus.',
    none: 'No plan is chosen yet.',
    later: 'Payments are not open yet; they come later.',
    seePlans: 'See the plans',
    startFree: 'Start free',
    landingLink: 'See the plans and their limits'
  }
} as const satisfies Record<Language, object>

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the plans and the checkout in ${language}`, () => {
    test('the plans page shows the plans with the limits of the free one and the prices of the paid ones', async ({
      page
    }) => {
      await page.goto(`/${language}/plans`)

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.plans)
      await expect(page.getByRole('heading', { level: 2 })).toHaveText(text.names)
      const free = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: text.names[0] }) })
      for (const [name, value] of Object.entries(text.limits)) {
        await expect(free.locator('dt', { hasText: name }).locator('xpath=following-sibling::dd[1]')).toHaveText(value)
      }
      await expect(
        free.locator('dt', { hasText: text.retention[0] }).locator('xpath=following-sibling::dd[1]')
      ).toHaveText(text.retention[1])
      await expect(free.getByRole('link', { name: text.startFree })).toHaveAttribute('href', `/${language}/sign-up`)
      // The paid plans show their prices (an admin may change them: the spec of the admin area puts them back), the free one shows none
      await expect(page.getByTestId('plan-price')).toHaveCount(2)
      await expect(free.getByTestId('plan-price')).toHaveCount(0)
      await noOverflow(page)
    })

    test('the landing page links to the plans, and a paid plan leads to the checkout, which takes no payment', async ({
      page
    }) => {
      await page.goto(`/${language}`)
      await page.getByRole('link', { name: text.landingLink }).click()
      await expect(page).toHaveURL(`/${language}/plans`)

      await page.getByRole('link', { name: text.choose }).click()
      await expect(page).toHaveURL(`/${language}/checkout?plan=plus`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.checkout)
      await expect(page.getByText(text.chosen)).toBeVisible()
      await expect(page.getByRole('status')).toContainText(text.later)
      await expect(page.getByRole('textbox')).toHaveCount(0)
      await noOverflow(page)

      await page.getByRole('link', { name: text.seePlans }).click()
      await expect(page).toHaveURL(`/${language}/plans`)
    })

    test('the checkout names no plan for an unknown one in its address', async ({ page }) => {
      await page.goto(`/${language}/checkout?plan=nonsense`)

      await expect(page.getByText(text.none)).toBeVisible()
      await expect(page.getByRole('status')).toContainText(text.later)
      await expect(page.getByRole('link', { name: text.startFree })).toHaveAttribute('href', `/${language}/sign-up`)
      await noOverflow(page)
    })
  })
}

test.describe('the plans pages on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  test('fit 360 px', async ({ page }) => {
    for (const path of ['/en/plans', '/uk/plans', '/en/checkout?plan=pro', '/uk/checkout']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await noOverflow(page)
    }
  })
})
