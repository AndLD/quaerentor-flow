import { expect, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { noOverflow } from './support/bots'
import { openLanguage } from './support/language-tabs'

// The legal pages in the admin area (task 14.11): an admin publishes a version of the cookie notice, a user is asked to accept a new version of the
// terms at their next visit, and a version that waits is cancelled. A version of the terms in force asks every user of the service to accept it, so this spec
// runs alone, after all the others, and in turn for the two languages.

test.describe.configure({ mode: 'serial' })

const TEXT = {
  uk: {
    title: 'Юридичні сторінки',
    cookies: 'Повідомлення про куки',
    terms: 'Умови користування',
    privacy: 'Політика конфіденційності',
    write: 'Написати нову версію',
    form: 'Нова версія',
    textTitle: 'Заголовок',
    summary: { uk: 'Що змінилося, мовою: Українська', en: 'Що змінилося, мовою: English' },
    effectiveAt: 'Набуває чинності',
    publish: 'Опублікувати версію',
    publishNow: 'Так, опублікувати',
    published: /^Версію .+ опубліковано\.$/,
    waits: 'Чекає на чинність',
    cancel: 'Скасувати цю версію',
    cancelNow: 'Скасувати версію',
    accept: 'Прийняти й іти далі',
    revised: 'Повідомлення про куки, нова редакція',
    version: /^Версія від /,
    notFound: 'Сторінку не знайдено'
  },
  en: {
    title: 'Legal pages',
    cookies: 'Cookie notice',
    terms: 'Terms of use',
    privacy: 'Privacy policy',
    write: 'Write a new version',
    form: 'A new version',
    textTitle: 'Title',
    summary: { uk: 'What changed, in Українська', en: 'What changed, in English' },
    effectiveAt: 'Takes effect',
    publish: 'Publish the version',
    publishNow: 'Yes, publish it',
    published: /^Version .+ is published\.$/,
    waits: 'Waits to take effect',
    cancel: 'Cancel this version',
    cancelNow: 'Cancel the version',
    accept: 'Accept and go on',
    revised: 'Cookie notice, revised',
    version: /^Version of /,
    notFound: 'Page not found'
  }
} as const satisfies Record<Language, object>

const textOf = (title: string): object => ({
  title,
  lead: `${title}: a lead`,
  sections: [{ heading: '1. One', paragraphs: ['A paragraph of the new version.'] }]
})
const TEXTS = (title: string): object => ({ uk: textOf(`${title} (uk)`), en: textOf(`${title} (en)`) })
const SUMMARY = { uk: 'Зміни', en: 'Changes' }

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the legal pages in the admin area in ${language}`, () => {
    test('publishes a new version of the cookie notice, which the page then shows with its version', async ({
      page
    }) => {
      await adminOf(page, language, ['legal.manage'])
      await page.goto(`/${language}/admin/legal`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      await noOverflow(page)

      const card = page.getByRole('region', { name: text.cookies })
      await card.getByRole('button', { name: text.write }).click()
      const form = card.getByRole('form', { name: text.form })
      await openLanguage(form, language)
      await form.getByLabel(text.textTitle).fill(text.revised)
      await openLanguage(form, 'uk')
      await form.getByLabel(text.summary.uk).fill('Зміни')
      await openLanguage(form, 'en')
      await form.getByLabel(text.summary.en).fill('Changes')
      await noOverflow(page)
      await form.getByRole('button', { name: text.publish }).click()
      await form.getByRole('button', { name: text.publishNow }).click()

      await expect(card.getByRole('status')).toHaveText(text.published)
      await expect(card.getByRole('listitem').first()).toContainText(language === 'uk' ? 'Зміни' : 'Changes')
      await page.goto(`/${language}/cookies`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.revised)
      await expect(page.getByText(text.version)).toBeVisible()
      await noOverflow(page)
    })

    test('asks a user to accept a new version of the terms at their next visit, and counts who did', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['legal.manage'])
      const user = await (await browser.newContext()).newPage()
      await signedInAccount(user, language)
      try {
        expect(((await (await user.request.get('/api/account/legal')).json()) as { accepted: boolean }).accepted).toBe(
          true
        )

        const published = await page.request.post('/api/admin/legal/terms', {
          data: { texts: TEXTS('Terms'), summary: SUMMARY }
        })
        expect(published.status()).toBe(201)

        await user.goto(`/${language}/app`)
        await expect(user).toHaveURL(new RegExp(`/${language}/accept-terms`))
        await noOverflow(user)
        await user.getByRole('checkbox').check()
        await user.getByRole('button', { name: text.accept }).click()
        await expect(user).not.toHaveURL(new RegExp('/accept-terms'))
        expect(((await (await user.request.get('/api/account/legal')).json()) as { accepted: boolean }).accepted).toBe(
          true
        )

        // The admin is a user too: they accept the new version before the admin area opens to them
        expect((await page.request.post('/api/account/legal')).ok()).toBe(true)
        await page.goto(`/${language}/admin/legal`)
        const terms = page.getByRole('region', { name: text.terms })
        await expect(terms.getByRole('listitem').first()).toContainText(/\d+ (of|із) \d+/)
        await page.goto(`/${language}/terms`)
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Terms (${language})`)
      } finally {
        await user.context().close()
      }
    })

    test('schedules a version of the privacy policy, which waits, and cancels it after a confirmation', async ({
      page
    }) => {
      await adminOf(page, language, ['legal.manage'])
      await page.goto(`/${language}/admin/legal`)
      const card = page.getByRole('region', { name: text.privacy })
      const before = await card.getByRole('listitem').count()

      await card.getByRole('button', { name: text.write }).click()
      const form = card.getByRole('form', { name: text.form })
      await openLanguage(form, 'uk')
      await form.getByLabel(text.summary.uk).fill('Зміни')
      await openLanguage(form, 'en')
      await form.getByLabel(text.summary.en).fill('Changes')
      const inTwoDays = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 16)
      await form.getByLabel(text.effectiveAt).fill(inTwoDays)
      await form.getByRole('button', { name: text.publish }).click()
      await form.getByRole('button', { name: text.publishNow }).click()
      await expect(card.getByRole('status')).toHaveText(text.published)

      await expect(card.getByRole('listitem')).toHaveCount(before + 1)
      await expect(card.getByText(text.waits)).toBeVisible()
      await noOverflow(page)
      await card.getByRole('button', { name: text.cancel }).click()
      await card.getByRole('button', { name: text.cancelNow }).click()

      await expect(card.getByRole('listitem')).toHaveCount(before)
      await expect(card.getByText(text.waits)).toHaveCount(0)
    })

    test('is not there for an admin without the permission', async ({ page }) => {
      await adminOf(page, language, ['users.view'])

      await page.goto(`/${language}/admin/legal`)

      await expect(page.getByRole('heading', { name: text.notFound })).toBeVisible()
      expect((await page.request.get('/api/admin/legal')).status()).toBe(403)
      expect(
        (await page.request.post('/api/admin/legal/terms', { data: { texts: TEXTS('X'), summary: SUMMARY } })).status()
      ).toBe(403)
    })
  })
}
