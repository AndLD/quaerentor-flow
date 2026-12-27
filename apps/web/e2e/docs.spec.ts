import { expect, test } from '@playwright/test'
import type { Language } from './support/account'
import { noOverflow } from './support/bots'

// The documentation (task 14.4): its index and its four pages in both languages, the way from the landing page through them by the navigation
// and the pager, and no sideways scroll at a phone's width or the desktop's (the phone and the desktop are the two projects of the run).
const DOCS = {
  uk: {
    landing: 'Документація',
    title: 'Документація',
    nav: 'Сторінки документації',
    pager: 'Сторінки документації одна за одною',
    next: /^Далі: /,
    previous: /^Назад: /,
    toCabinet: 'Відкрити кабінет',
    all: 'Усі сторінки',
    pages: [
      ['set-up-a-bot', 'Налаштуйте свого першого бота', '1. Перш ніж почати'],
      ['criteria', 'Критерії пошуку бота', '1. Опис'],
      ['template', 'Шаблон допису', '1. Мова й теми'],
      ['channels', 'Підключіть канали бота', '1. Три способи публікувати'],
      ['sharing', 'Поділитися ботом з іншими людьми', '1. Що може гість'],
      ['bots-library', 'Бібліотека ботів: скопіюйте бота або опублікуйте свого', '1. Скопіювати бота']
    ]
  },
  en: {
    landing: 'Documentation',
    title: 'Documentation',
    nav: 'Documentation pages',
    pager: 'Documentation pages, one after another',
    next: /^Next: /,
    previous: /^Previous: /,
    toCabinet: 'Open the cabinet',
    all: 'All pages',
    pages: [
      ['set-up-a-bot', 'Set up your first bot', '1. Before you start'],
      ['criteria', 'The search criteria of a bot', '1. The description'],
      ['template', 'The template of a post', '1. Language and topics'],
      ['channels', 'Connect the channels of a bot', '1. Three ways to publish'],
      ['sharing', 'Share a bot with other people', '1. What a guest may do'],
      ['bots-library', 'The bots library: copy a bot, or publish yours', '1. Copy a bot']
    ]
  }
} as const satisfies Record<Language, object>

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = DOCS[language]

  test.describe(`the documentation in ${language}`, () => {
    test('is reached from the landing page and lists its pages in order', async ({ page }) => {
      await page.goto(`/${language}`)
      // The card of the landing page; the header's own link to the documentation (I-226) is tried in site-header.spec.ts
      await page
        .getByRole('main')
        .getByRole('link', { name: new RegExp(text.landing) })
        .click()

      await expect(page).toHaveURL(`/${language}/docs`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      const cards = page.getByRole('main').getByRole('list').last().getByRole('link')
      await expect(cards).toHaveCount(text.pages.length)
      for (const [index, [slug, title]] of text.pages.entries()) {
        await expect(cards.nth(index)).toContainText(title)
        await expect(cards.nth(index)).toHaveAttribute('href', `/${language}/docs/${slug}`)
      }
      await noOverflow(page)
    })

    test('has every page in a long read, which does not scroll sideways', async ({ page }) => {
      for (const [slug, title, first] of text.pages) {
        await page.goto(`/${language}/docs/${slug}`)

        await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
        await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(first)
        await expect(page).toHaveTitle(new RegExp(title))
        await noOverflow(page)
      }
    })

    test('is followed page by page with the pager, and the navigation marks the page shown', async ({ page }) => {
      await page.goto(`/${language}/docs/${text.pages[0][0]}`)
      await expect(page.getByRole('link', { name: text.previous })).toHaveCount(0)

      for (const [index, [slug, title]] of text.pages.entries()) {
        await expect(page).toHaveURL(`/${language}/docs/${slug}`)
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
        const nav = page.getByRole('navigation', { name: text.nav })
        await expect(nav.locator('a[aria-current="page"]')).toHaveText(title)
        const pager = page.getByRole('navigation', { name: text.pager })
        const last = index === text.pages.length - 1
        if (last) break
        await pager.getByRole('link', { name: text.next }).click()
      }

      await expect(
        page.getByRole('navigation', { name: text.pager }).getByRole('link', { name: text.toCabinet })
      ).toHaveAttribute('href', `/${language}/app`)
      await page.getByRole('navigation', { name: text.pager }).getByRole('link', { name: text.previous }).click()
      await expect(page).toHaveURL(`/${language}/docs/${text.pages[text.pages.length - 2]?.[0] ?? ''}`)
      await noOverflow(page)
    })

    test('links its texts to the other pages and goes back to the index', async ({ page }) => {
      await page.goto(`/${language}/docs/${text.pages[0][0]}`)
      // A link inside the text of the page, not the navigation's
      await page.locator('article :is(p, li) a[href$="/docs/criteria"]').first().click()
      await expect(page).toHaveURL(`/${language}/docs/criteria`)

      await page.getByRole('navigation', { name: text.nav }).getByRole('link', { name: text.all }).click()
      await expect(page).toHaveURL(`/${language}/docs`)
    })
  })
}

test('switches the language on a page of the documentation and stays on that page', async ({ page }) => {
  await page.goto('/en/docs/channels')
  await page.getByRole('combobox', { name: 'Language' }).selectOption('uk')

  await expect(page).toHaveURL('/uk/docs/channels')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Підключіть канали бота')
})

test('answers a page that does not exist with the not-found page', async ({ page }) => {
  const response = await page.goto('/en/docs/nowhere')

  expect(response?.status()).toBe(404)
})
