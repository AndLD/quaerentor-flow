import { PERMISSIONS } from '@quaerentor/contracts'
import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { adminOf } from './support/admin'
import { createAccount, signInThroughApi } from './support/account'
import { scrollOverflow } from './support/device-width'
import { expectUsableOnPhone, PHONE_WIDTH } from './support/phone'

// Task 26.4: the website in Polish, a language in preview: it runs where the build offers it (`NEXT_PUBLIC_PREVIEW_LANGUAGES=true`), as the tasks that
// write the new languages run it, and task 26.7 turns it on for CI. The public pages, the cabinet and the admin area, at the phone and at the desktop.

const PREVIEW = process.env['NEXT_PUBLIC_PREVIEW_LANGUAGES'] === 'true'
const pl = messages.pl

// The languages are named in their own language wherever the website names them, in the editors too: «Українська» is not a text that stayed behind
const NATIVE_NAMES = /Українська|Русский/g
const CYRILLIC = /.{0,30}\p{Script=Cyrillic}.{0,30}/u

/** The editors of the admin area show the text of every language, Ukrainian's too, so that their Cyrillic letters are the texts that they edit. */
const EDITORS = ['website', 'legal', 'notices', 'content']

async function expectPolishAndFits(page: Page, where: string, editor = false): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('lang', 'pl')
  // The names of the languages in the switch are each in their own language: «Українська» is not a text that stayed behind
  const text = await page.locator('body').evaluate((body) => {
    const copy = body.cloneNode(true) as HTMLElement
    copy.querySelectorAll('select, [role="tab"]').forEach((select) => {
      select.remove()
    })
    return copy.textContent
  })
  if (!editor)
    expect(text.replaceAll(NATIVE_NAMES, '').match(CYRILLIC)?.[0], `${where} has no Cyrillic letter`).toBeUndefined()
  const overflow = await scrollOverflow(page)
  const beyond =
    overflow <= 0
      ? []
      : await page.evaluate((width) => {
          const wide = [...document.body.querySelectorAll('*')].filter(
            (element) =>
              element.getBoundingClientRect().right > width &&
              ![...element.children].some((child) => child.getBoundingClientRect().right > width)
          )
          return wide
            .slice(0, 5)
            .map((element) => `${element.tagName}.${element.className} ${(element.textContent ?? '').slice(0, 40)}`)
        }, page.viewportSize()?.width ?? 0)
  expect(overflow, `${where} scrolls sideways: ${beyond.join(' | ')}`).toBeLessThanOrEqual(0)
  if ((page.viewportSize()?.width ?? 0) <= PHONE_WIDTH + 25) await expectUsableOnPhone(page, where)
}

test.describe('the website in Polish', () => {
  test.skip(!PREVIEW, 'this build is the build of production: set NEXT_PUBLIC_PREVIEW_LANGUAGES=true to run it')

  test('shows the public pages, with no text of another language and nothing cut', async ({ page }) => {
    await page.goto('/pl')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(pl.Site.title)
    await expectPolishAndFits(page, '/pl')

    for (const path of [
      'sign-up',
      'sign-in',
      'plans',
      'docs',
      'docs/set-up-a-bot',
      'docs/criteria',
      'docs/template',
      'docs/channels',
      'docs/bots-library',
      'terms',
      'privacy',
      'cookies'
    ]) {
      await page.goto(`/pl/${path}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectPolishAndFits(page, `/pl/${path}`)
    }
  })

  test('says on its legal pages that the Ukrainian version counts', async ({ page }) => {
    for (const path of ['terms', 'privacy', 'cookies']) {
      await page.goto(`/pl/${path}`)
      await expect(page.getByText('To jest tłumaczenie. Jeśli wersje się różnią, obowiązuje ukraińska.')).toBeVisible()
    }
  })

  test('shows a person their cabinet and settings in Polish, with nothing cut', async ({ page }) => {
    const account = await createAccount(page.request, 'uk')
    await signInThroughApi(page, account)

    await page.goto('/pl/app')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(pl.Cabinet.title)
    await expectPolishAndFits(page, '/pl/app')

    for (const path of ['bots', 'keys', 'settings', 'settings/security', 'settings/notifications']) {
      await page.goto(`/pl/app/${path}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectPolishAndFits(page, `/pl/app/${path}`)
    }
  })

  test('shows an admin the admin area in Polish, with nothing cut', async ({ page }) => {
    await adminOf(page, 'uk', PERMISSIONS)

    for (const path of [
      '',
      'dashboard',
      'users',
      'bots',
      'roles',
      'admins',
      'signup',
      'content',
      'maintenance',
      'audit',
      'posts',
      'queues',
      'runners',
      'notices',
      'emails',
      'analytics',
      'data-requests',
      'search',
      'bots-library',
      'library',
      'defaults',
      'website',
      'legal',
      'deletions'
    ]) {
      await page.goto(`/pl/admin${path === '' ? '' : `/${path}`}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectPolishAndFits(page, `/pl/admin/${path}`, EDITORS.includes(path))
    }
  })
})
