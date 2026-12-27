import { PERMISSIONS } from '@quaerentor/contracts'
import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { adminOf } from './support/admin'
import { createAccount, signInThroughApi } from './support/account'
import { scrollOverflow } from './support/device-width'
import { expectUsableOnPhone, PHONE_WIDTH } from './support/phone'

// Task 26.7: the website in German (after 26.3, which looked at it by hand) (offered to everyone since task 26.7, so it runs in every build). The public pages, the cabinet and the admin area,
// at the phone and at the desktop.

const de = messages.de

// The languages are named in their own language wherever the website names them, in the editors too: «Українська» is not a text that stayed behind
const NATIVE_NAMES = /Українська|Русский/g
const CYRILLIC = /.{0,30}\p{Script=Cyrillic}.{0,30}/u

/** The editors of the admin area show the text of every language, Ukrainian's too, so that their Cyrillic letters are the texts that they edit. */
const EDITORS = ['website', 'legal', 'notices', 'content']

async function expectGermanAndFits(page: Page, where: string, editor = false): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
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
            .map((element) => `${element.tagName}.${element.className} ${element.textContent.slice(0, 40)}`)
        }, page.viewportSize()?.width ?? 0)
  expect(overflow, `${where} scrolls sideways: ${beyond.join(' | ')}`).toBeLessThanOrEqual(0)
  if ((page.viewportSize()?.width ?? 0) <= PHONE_WIDTH + 25) await expectUsableOnPhone(page, where)
}

test.describe('the website in German', () => {
  test('shows the public pages, with no text of another language and nothing cut', async ({ page }) => {
    await page.goto('/de')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(de.Site.title)
    await expectGermanAndFits(page, '/de')

    for (const path of [
      'sign-up',
      'sign-in',
      'plans',
      'docs',
      'docs/set-up-a-bot',
      'docs/criteria',
      'docs/template',
      'docs/channels',
      'docs/sharing',
      'docs/bots-library',
      'terms',
      'privacy',
      'cookies'
    ]) {
      await page.goto(`/de/${path}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectGermanAndFits(page, `/de/${path}`)
    }
  })

  test('says on its legal pages that the Ukrainian version counts', async ({ page }) => {
    for (const path of ['terms', 'privacy', 'cookies']) {
      await page.goto(`/de/${path}`)
      await expect(
        page.getByText('Dies ist eine Übersetzung. Weichen die Fassungen voneinander ab, gilt die ukrainische.')
      ).toBeVisible()
    }
  })

  test('shows a person their cabinet and settings in German, with nothing cut', async ({ page }) => {
    const account = await createAccount(page.request, 'uk')
    await signInThroughApi(page, account)

    await page.goto('/de/app')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(de.Cabinet.title)
    await expectGermanAndFits(page, '/de/app')

    for (const path of ['bots', 'keys', 'settings', 'settings/security', 'settings/notifications']) {
      await page.goto(`/de/app/${path}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectGermanAndFits(page, `/de/app/${path}`)
    }
  })

  test('shows an admin the admin area in German, with nothing cut', async ({ page }) => {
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
      await page.goto(`/de/admin${path === '' ? '' : `/${path}`}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectGermanAndFits(page, `/de/admin/${path}`, EDITORS.includes(path))
    }
  })
})
