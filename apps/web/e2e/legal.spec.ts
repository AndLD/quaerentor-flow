import { expect, test } from '@playwright/test'
import { chooseAtGoogle, type Language, PASSWORD, signedInAccount, STUB_CODE, uniqueEmail } from './support/account'
import { noOverflow } from './support/bots'
import { findingsOf, PHONE_WIDTH } from './support/phone'
import { TEXTS } from './support/texts'

// The legal pages (task 14.5): the terms of use and the privacy policy with the owner the backend names (made up, in
// apps/api/test/e2e/support/backend.mjs), the links to them on every page, and their acceptance at the sign-up and after a Google sign-up.
// The state of the API with no owner named is in apps/api/test/e2e/legal.test.ts.

const OWNER = { name: 'Test Owner', address: '1 Test Street, Test City', email: 'owner@example.test' }

const LEGAL = {
  uk: {
    terms: { path: 'terms', title: 'Умови користування', link: 'Умови користування' },
    privacy: { path: 'privacy', title: 'Політика конфіденційності', link: 'Політика конфіденційності' },
    who: 'Хто відповідає за сервіс',
    draft: 'чернетка, написана для власника',
    accept: 'Прийняти й іти далі',
    acceptTitle: 'Умови користування і політика конфіденційності'
  },
  en: {
    terms: { path: 'terms', title: 'Terms of use', link: 'Terms of use' },
    privacy: { path: 'privacy', title: 'Privacy policy', link: 'Privacy policy' },
    who: 'Who answers for the service',
    draft: 'a draft written for the owner',
    accept: 'Accept and go on',
    acceptTitle: 'Terms of use and privacy policy'
  }
} as const satisfies Record<Language, object>

const GOOGLE = { uk: 'Продовжити з Google', en: 'Continue with Google' } as const

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = LEGAL[language]
  const common = TEXTS[language]

  test.describe(`the legal pages in ${language}`, () => {
    for (const kind of ['terms', 'privacy'] as const) {
      test(`show the ${kind} with the owner and the version, and no draft note`, async ({ page }) => {
        await page.goto(`/${language}/${text[kind].path}`)

        await expect(page.getByRole('heading', { level: 1 })).toHaveText(text[kind].title)
        await expect(page.getByText(text.who)).toBeVisible()
        await expect(page.getByText(OWNER.name)).toBeVisible()
        await expect(page.getByText(OWNER.address)).toBeVisible()
        await expect(page.getByRole('link', { name: OWNER.email })).toHaveAttribute('href', `mailto:${OWNER.email}`)
        await expect(page.getByText(text.draft)).toHaveCount(0)
        await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible()
        await noOverflow(page)
      })
    }

    test('are linked from the landing page, the account pages and the cabinet, and the links open them', async ({
      page
    }) => {
      for (const path of ['', '/sign-in', '/sign-up', '/terms']) {
        await page.goto(`/${language}${path}`)
        const footer = page.getByRole('contentinfo')
        await expect(footer.getByRole('link', { name: text.terms.link })).toHaveAttribute('href', `/${language}/terms`)
        await expect(footer.getByRole('link', { name: text.privacy.link })).toHaveAttribute(
          'href',
          `/${language}/privacy`
        )
        await noOverflow(page)
      }

      await signedInAccount(page, language)
      await page.goto(`/${language}/app/bots`)
      const footer = page.getByRole('contentinfo')
      await expect(footer.getByRole('link', { name: text.privacy.link })).toBeVisible()
      await footer.getByRole('link', { name: text.privacy.link }).click()
      await expect(page).toHaveURL(`/${language}/privacy`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.privacy.title)
    })

    test('are linked in the words of the box that accepts them at the sign-up, which opens them in a new tab', async ({
      page,
      context
    }) => {
      await page.goto(`/${language}/sign-up`)
      const terms = page.getByRole('link', {
        name: language === 'uk' ? 'умови користування' : 'terms of use',
        exact: true
      })
      await expect(terms).toHaveAttribute('href', `/${language}/terms`)
      const opened = context.waitForEvent('page')
      await terms.click()
      await expect((await opened).getByRole('heading', { level: 1 })).toHaveText(text.terms.title)
    })

    test('are accepted at the sign-up, so that the first sign-in goes straight to the cabinet', async ({ page }) => {
      const email = uniqueEmail('accepted')
      await page.goto(`/${language}/sign-up`)
      await page.getByLabel(common.email, { exact: true }).fill(email)
      await page.getByLabel(common.password, { exact: true }).fill(PASSWORD)
      await page.getByRole('checkbox', { name: common.terms }).check()
      await page.getByRole('button', { name: common.signUp }).click()
      await expect(page).toHaveURL(`/${language}/confirm-email`)
      await page.getByLabel(common.code, { exact: true }).fill(STUB_CODE)
      await page.getByRole('button', { name: common.confirm, exact: true }).click()
      await page.getByLabel(common.password, { exact: true }).fill(PASSWORD)
      await page.getByRole('button', { name: common.signIn }).click()

      await expect(page).toHaveURL(`/${language}/app/welcome`)
      const legal = await page.request.get('/api/account/legal')
      expect(await legal.json()).toMatchObject({ accepted: true, published: true })
    })

    test('are asked of a person who signed up with Google, who accepts them and goes on to the cabinet', async ({
      page
    }) => {
      await page.goto(`/${language}/sign-up`)
      await page.getByRole('link', { name: GOOGLE[language] }).click()
      await chooseAtGoogle(page, uniqueEmail('google-terms'))

      await expect(page).toHaveURL(new RegExp(`/${language}/accept-terms`))
      await expect(page.getByText(text.acceptTitle).first()).toBeVisible()
      await noOverflow(page)
      expect(((await (await page.request.get('/api/account/legal')).json()) as { accepted: boolean }).accepted).toBe(
        false
      )
      await page.getByRole('button', { name: text.accept }).click()
      await expect(page.getByRole('checkbox')).toHaveAttribute('aria-invalid', 'true')

      await page.getByRole('checkbox').check()
      await page.getByRole('button', { name: text.accept }).click()

      await expect(page).toHaveURL(`/${language}/app/welcome`)
      expect(((await (await page.request.get('/api/account/legal')).json()) as { accepted: boolean }).accepted).toBe(
        true
      )
    })
  })
}

// The privacy policy of 2027-01-02 (I-232, 27.6, I-242, I-243, 18.9), read at a phone's width in each language: its version, the lines on sharing a bot, on the readers, on the news searches, on the reports to support and on Sentry, and nothing that
// scrolls sideways, lies outside the screen, is too small to press or is covered.
const SHARING_LINE = {
  uk: 'Люди, яким ви відкрили бота',
  en: 'People you share a bot with',
  ru: 'Люди, которым вы открыли бота',
  fr: 'Les personnes avec qui vous partagez un bot',
  de: 'Menschen, mit denen Sie einen Bot teilen',
  pl: 'Osoby, którym udostępniasz bota'
} as const

const READERS_LINE = {
  uk: 'Читачі: якщо адміністратор сервісу запросив вас',
  en: 'Readers: if an admin of the service invited you',
  ru: 'Читатели: если администратор сервиса пригласил вас',
  fr: 'Lecteurs : si un administrateur du service',
  de: 'Leser: Wenn ein Admin des Dienstes Sie eingeladen hat',
  pl: 'Czytelnicy: jeśli administrator usługi zaprosił Cię'
} as const

const REPORTS_LINE = {
  uk: 'Ваші звернення до підтримки, якщо ви надсилаєте',
  en: 'Your reports to support, if you send any',
  ru: 'Ваши обращения в поддержку, если вы отправляете',
  fr: 'Vos signalements à l’assistance, si vous en envoyez',
  de: 'Ihre Meldungen an den Support, wenn Sie welche',
  pl: 'Twoje zgłoszenia do wsparcia, jeśli wysyłasz'
} as const

const SENTRY_LINE = {
  uk: 'Sentry, служба збору помилок програм',
  en: 'Sentry, a service that collects the errors of programs',
  ru: 'Sentry, служба сбора ошибок программ',
  fr: 'Sentry, un service qui recueille les erreurs des programmes',
  de: 'Sentry, ein Dienst, der die Fehler von Programmen sammelt',
  pl: 'Sentry, usługa zbierająca błędy programów'
} as const

test.describe('the privacy policy on a phone', () => {
  test.use({ viewport: { width: PHONE_WIDTH, height: 800 } })

  for (const [language, line] of Object.entries(SHARING_LINE)) {
    test(`names what sharing a bot keeps, in ${language}, and fits`, async ({ page }) => {
      await page.goto(`/${language}/privacy`)

      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByText('2027-01-02')).toBeVisible()
      await expect(page.getByText('www.bing.com', { exact: false })).toBeVisible()
      await expect(page.getByText(line, { exact: false })).toBeVisible()
      await expect(page.getByText(READERS_LINE[language as keyof typeof READERS_LINE], { exact: false })).toBeVisible()
      await expect(page.getByText(REPORTS_LINE[language as keyof typeof REPORTS_LINE], { exact: false })).toBeVisible()
      await expect(page.getByText(SENTRY_LINE[language as keyof typeof SENTRY_LINE], { exact: false })).toBeVisible()
      expect(await findingsOf(page)).toEqual([])
    })
  }
})
