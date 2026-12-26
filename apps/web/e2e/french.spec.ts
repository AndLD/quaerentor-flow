import { PERMISSIONS } from '@quaerentor/contracts'
import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { adminOf } from './support/admin'
import { PASSWORD, signInThroughApi, STUB_CODE, uniqueEmail } from './support/account'
import { scrollOverflow } from './support/device-width'
import { expectUsableOnPhone, PHONE_WIDTH } from './support/phone'

// Task 26.2: the website in French. French is in preview until task 26.7, so this spec runs only where the build offers it
// (`NEXT_PUBLIC_PREVIEW_LANGUAGES=true` in the environment of the run, and `PREVIEW_LANGUAGES=true` for the API); the production build skips it.

const PREVIEW = process.env['NEXT_PUBLIC_PREVIEW_LANGUAGES'] === 'true'
const fr = messages.fr

test.describe('the website in French', () => {
  test.skip(!PREVIEW, 'this build is the build of production: set NEXT_PUBLIC_PREVIEW_LANGUAGES=true to run it')

  async function expectFrenchAndFits(page: Page, where: string): Promise<void> {
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
    // The names of the languages in the switch, in the settings and on the tabs of the editors are each in their own language: «Українська» is not a text that stayed behind
    const text = await page.locator('body').evaluate((body) => {
      const copy = body.cloneNode(true) as HTMLElement
      copy.querySelectorAll('select, textarea, script, [role="tab"]').forEach((name) => {
        name.remove()
      })
      return copy.textContent
    })
    // A language is named by itself wherever the editors say which one a field is of
    const named = text.replaceAll('Українська', '').replaceAll('Русский', '')
    expect(named.match(/.{0,30}\p{Script=Cyrillic}.{0,30}/u)?.[0] ?? null, `${where} has no Cyrillic letter`).toBeNull()
    expect(await scrollOverflow(page), `${where} scrolls sideways`).toBeLessThanOrEqual(0)
    if ((page.viewportSize()?.width ?? 0) <= PHONE_WIDTH + 25) await expectUsableOnPhone(page, where)
  }

  /** An account whose language is French, made as the sign-up of the API makes it, signed in. */
  async function frenchAccount(page: Page): Promise<void> {
    const email = uniqueEmail('francais')
    const signUp = await page.request.post('/api/sign-up', {
      data: { email, password: PASSWORD, language: 'fr', acceptsTerms: true }
    })
    expect(signUp.ok()).toBe(true)
    expect((await page.request.post('/api/sign-up/confirm', { data: { email, code: STUB_CODE } })).ok()).toBe(true)
    await signInThroughApi(page, { email, password: PASSWORD, language: 'uk' })
  }

  test('shows the public pages, with no text of another language and nothing cut', async ({ page }) => {
    await page.goto('/fr')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(fr.Site.title)
    await expectFrenchAndFits(page, '/fr')

    const paths = ['sign-up', 'sign-in', 'plans', 'docs', 'terms', 'privacy', 'cookies']
    for (const path of [
      ...paths,
      ...['set-up-a-bot', 'criteria', 'template', 'channels', 'bots-library'].map((page) => `docs/${page}`)
    ]) {
      await page.goto(`/fr/${path}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectFrenchAndFits(page, `/fr/${path}`)
    }
  })

  test('says on its legal pages that the Ukrainian version counts', async ({ page }) => {
    for (const path of ['terms', 'privacy', 'cookies']) {
      await page.goto(`/fr/${path}`)
      await expect(
        page.getByText('En cas de divergence entre les versions, la version ukrainienne fait foi.')
      ).toBeVisible()
    }
  })

  test('shows a person in French their cabinet, their bots and their settings, and keeps the language of the account', async ({
    page
  }) => {
    await frenchAccount(page)

    await page.goto('/fr/app')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(fr.Cabinet.title)
    await expectFrenchAndFits(page, '/fr/app')

    for (const path of [
      'app/bots',
      'app/keys',
      'app/settings',
      'app/settings/notifications',
      'app/settings/security'
    ]) {
      await page.goto(`/fr/${path}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectFrenchAndFits(page, `/fr/${path}`)
    }

    await page.goto('/fr/app/settings')
    const card = page.getByRole('region', { name: fr.Settings.preferences.title })
    await expect(card.getByRole('combobox', { name: fr.Settings.preferences.language })).toHaveValue('fr')
    expect(((await (await page.request.get('/api/account')).json()) as { language: string }).language).toBe('fr')
  })

  test('shows an admin the pages of the admin area in French, nothing cut', async ({ page }) => {
    await adminOf(page, 'en', PERMISSIONS)

    for (const path of [
      'admin',
      'admin/roles',
      'admin/admins',
      'admin/users',
      'admin/bots',
      'admin/bots-library',
      'admin/library',
      'admin/website',
      'admin/legal',
      'admin/notices',
      'admin/signup',
      'admin/audit',
      'admin/dashboard',
      'admin/queues',
      'admin/defaults'
    ]) {
      await page.goto(`/fr/${path}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectFrenchAndFits(page, `/fr/${path}`)
    }
  })
})
