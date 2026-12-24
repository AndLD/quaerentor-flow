import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { createAccount, signInThroughApi } from './support/account'
import { scrollOverflow } from './support/device-width'
import { expectUsableOnPhone, PHONE_WIDTH } from './support/phone'

// I-91: the website in Russian, the third language. Ukrainian stays the first version: a browser set to Russian opens it in Ukrainian, and only
// the person's own choice opens Russian. The specs of the other pages keep their texts in two languages; this one holds the third.

const ru = messages.ru

/** What the page shows is Russian: no letter that only Ukrainian has, in a text that Russian readers see. */
const UKRAINIAN_LETTERS = /.{0,30}[іїєґІЇЄҐ].{0,30}/

async function expectRussianAndFits(page: Page, where: string): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru')
  // The names of the languages in the switch and in the settings are each in their own language: «Українська» is not a text that stayed behind
  const text = await page.locator('body').evaluate((body) => {
    const copy = body.cloneNode(true) as HTMLElement
    copy.querySelectorAll('select').forEach((select) => {
      select.remove()
    })
    return copy.innerText || copy.textContent
  })
  expect(text?.match(UKRAINIAN_LETTERS)?.[0] ?? null, `${where} has no Ukrainian letter`).toBeNull()
  expect(await scrollOverflow(page), `${where} scrolls sideways`).toBeLessThanOrEqual(0)
  if ((page.viewportSize()?.width ?? 0) <= PHONE_WIDTH + 25) await expectUsableOnPhone(page, where)
}

test.describe('the website in Russian', () => {
  test('shows the public pages, with no text of another language and nothing cut', async ({ page }) => {
    await page.goto('/ru')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(ru.Site.title)
    await expectRussianAndFits(page, '/ru')

    for (const path of ['sign-up', 'sign-in', 'docs', 'docs/channels', 'terms', 'privacy', 'cookies']) {
      await page.goto(`/ru/${path}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectRussianAndFits(page, `/ru/${path}`)
    }
  })

  test('says on its legal pages that the Ukrainian version counts', async ({ page }) => {
    for (const path of ['terms', 'privacy', 'cookies']) {
      await page.goto(`/ru/${path}`)
      await expect(page.getByText('Это перевод. Если версии расходятся, действует украинская.')).toBeVisible()
    }
  })

  test('shows a person in Russian their cabinet and settings, and keeps the language of the account', async ({
    page
  }) => {
    const account = await createAccount(page.request, 'ru')
    await signInThroughApi(page, account)

    await page.goto('/ru/app')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(ru.Cabinet.title)
    await expectRussianAndFits(page, '/ru/app')

    await page.goto('/ru/app/settings')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(ru.Settings.title)
    const card = page.getByRole('region', { name: ru.Settings.preferences.title })
    await expect(card.getByRole('combobox', { name: ru.Settings.preferences.language })).toHaveValue('ru')
    await expectRussianAndFits(page, '/ru/app/settings')

    expect(((await (await page.request.get('/api/account')).json()) as { language: string }).language).toBe('ru')
  })

  test('is chosen in the settings, which opens the same page in it', async ({ page }) => {
    const account = await createAccount(page.request, 'uk')
    await signInThroughApi(page, account)

    await page.goto('/uk/app/settings')
    const card = page.getByRole('region', { name: messages.uk.Settings.preferences.title })
    await card.getByRole('combobox', { name: messages.uk.Settings.preferences.language }).selectOption('ru')
    await card.getByRole('button', { name: messages.uk.Settings.save }).click()

    await expect(page).toHaveURL('/ru/app/settings')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(ru.Settings.title)
  })
})

test.describe('a browser set to Russian', () => {
  test.use({ locale: 'ru-RU', extraHTTPHeaders: { 'accept-language': 'ru-RU,ru;q=0.9' } })

  test('opens the website in Ukrainian, with the switch in sight, and keeps Russian once the person chooses it', async ({
    page
  }) => {
    await page.goto('/')
    await expect(page).toHaveURL('/uk')
    await expect(page.locator('html')).toHaveAttribute('lang', 'uk')
    const switcher = page.getByRole('combobox', { name: messages.uk.Common.languageSwitch })
    await expect(switcher).toBeVisible()

    await switcher.selectOption('ru')
    await expect(page).toHaveURL('/ru')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(ru.Site.title)

    await page.goto('/')
    await expect(page).toHaveURL('/ru')
  })
})
