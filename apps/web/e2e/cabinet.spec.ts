import { expect, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'

const LANGUAGES = [
  {
    language: 'uk',
    plan: 'Ваш тариф: Безкоштовний',
    runs: 'Залишилось запусків',
    bots: 'Боти',
    of: ['2 із 2', '0 із 1']
  },
  { language: 'en', plan: 'Your plan: Free', runs: 'Runs left', bots: 'Bots', of: ['2 of 2', '0 of 1'] }
] as const satisfies readonly { language: Language; plan: string; runs: string; bots: string; of: readonly string[] }[]

for (const { language, plan, runs, bots, of } of LANGUAGES) {
  test(`the home page of the cabinet shows the Free plan's runs left and bots used in ${language}`, async ({
    page
  }) => {
    await signedInAccount(page, language)
    await page.goto(`/${language}/app`)

    const card = page.getByRole('region', { name: plan })
    await expect(card).toBeVisible()
    await expect(card.getByText(runs, { exact: true })).toBeVisible()
    await expect(card.getByText(of[0], { exact: true })).toBeVisible()
    await expect(card.getByText(bots, { exact: true })).toBeVisible()
    await expect(card.getByText(of[1], { exact: true })).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}
