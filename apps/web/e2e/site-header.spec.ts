import { expect, type Locator, type Page, test } from '@playwright/test'
import { LOCALES } from '../src/i18n/locales'
import { messages } from '../src/i18n/messages'
import { signedInAccount } from './support/account'
import { scrollOverflow } from './support/device-width'

// I-226: the header of the website: the navigation in its middle (Services, Pricing, Bots library, Documentation), "Sign in" and "Sign up" in place of
// "Cabinet" for a visitor, one menu button below 1024 pixels. The desktop project runs it at 1280 pixels, at 1024 (where the navigation begins) and at a
// tablet's 768, the phone project at 360, in the six languages, each entry led to where the table of the issue says, from the landing page and from the
// documentation. The bots library and the social project are hidden as the specs leave them, so their entries are in the specs of those pages
// (`bots-library.spec.ts`, `content-visibility.spec.ts`).

type Language = (typeof LOCALES)[number]
type Entry = 'how' | 'useCases' | 'pricing' | 'docs'

/** From this width the navigation stands in the header's middle (Tailwind's `lg`); below it one button opens one menu. */
const NAVIGATION = 1024
/** From this width "Sign up" and "Support us" are in the header (Tailwind's `sm`); below it they are entries of the menu. */
const ROOM = 640
const TABLET = 768

const headerOf = (page: Page): Locator => page.getByRole('banner')
const widthOf = (page: Page): number => page.viewportSize()?.width ?? 0
const hasNavigation = (page: Page): boolean => widthOf(page) >= NAVIGATION

async function setWidth(page: Page, width: number): Promise<void> {
  if (widthOf(page) !== width) await page.setViewportSize({ width, height: 900 })
}

/** Chooses an entry through the menu that holds it at the page's width: "Services" or the link of the navigation, or the one menu below it. */
async function choose(page: Page, language: Language, entry: Entry): Promise<void> {
  const words = messages[language]
  const label = {
    how: words.Landing.how.title,
    useCases: words.Site.nav.useCases,
    pricing: words.Site.nav.pricing,
    docs: words.Site.nav.docs
  }[entry]
  if (!hasNavigation(page)) {
    await headerOf(page).getByRole('button', { name: words.Site.nav.menu }).click()
    await page.getByRole('menuitem', { name: label, exact: true }).click()
    return
  }
  const nav = headerOf(page).getByRole('navigation', { name: words.Site.nav.label })
  if (entry === 'how' || entry === 'useCases') {
    await nav.getByRole('button', { name: words.Site.nav.services }).click()
    await page.getByRole('menuitem', { name: label, exact: true }).click()
  } else {
    await nav.getByRole('link', { name: label, exact: true }).click()
  }
}

/** One row, nothing under or over another, no sideways scroll, and the link that matters (the way in, or "Cabinet") in sight. */
async function expectOneRow(page: Page, inSight: Locator): Promise<void> {
  const header = headerOf(page)
  const found = await header.evaluate((element) => {
    const boxes = [...element.querySelectorAll('a, button, select')]
      .filter((item) => item.getClientRects().length > 0)
      .map((item) => item.getBoundingClientRect())
    const tops = new Set(boxes.map((box) => Math.round(box.top / 20)))
    const sorted = [...boxes].sort((a, b) => a.left - b.left)
    const overlapping = sorted.some((box, index) => index > 0 && box.left < (sorted[index - 1]?.right ?? 0) - 1)
    return { rows: tops.size, overlapping }
  })
  expect(found.rows, 'the header is one row').toBe(1)
  expect(found.overlapping, 'nothing of the header lies over another').toBe(false)
  expect(await scrollOverflow(page), 'the page scrolls sideways').toBeLessThanOrEqual(0)
  await expect(inSight).toBeInViewport({ ratio: 1 })
}

/** The widths of the desktop project (the navigation at two, the one menu at a tablet's), and the phone project's own; each is a test of its own, so that none runs long. */
const WIDTHS = [1280, NAVIGATION, TABLET, 360] as const

/** A width belongs to the project whose own width is on the same side of the phone's. */
const skipOtherProjects = (page: Page, width: number): boolean => widthOf(page) < ROOM !== width < ROOM

for (const language of LOCALES) {
  const words = messages[language]

  test.describe(`the header of the website in ${language}`, () => {
    for (const width of WIDTHS) {
      test(`is one row with "Sign in" in sight, and no "Cabinet" for a visitor, at ${String(width)} pixels`, async ({
        page
      }) => {
        test.skip(skipOtherProjects(page, width), 'another project’s width')
        await setWidth(page, width)
        for (const path of [`/${language}`, `/${language}/docs`, `/${language}/plans`]) {
          await page.goto(path)
          await expectOneRow(page, headerOf(page).getByRole('link', { name: words.Site.nav.signIn }))
          await expect(headerOf(page).getByRole('link', { name: words.Site.cabinet })).toHaveCount(0)
          await expect(headerOf(page).getByRole('link', { name: words.Site.nav.signIn })).toHaveAttribute(
            'href',
            `/${language}/sign-in`
          )
        }
      })
    }

    for (const width of [1280, TABLET, 360]) {
      test(`leads each entry where the table says, from the landing page and from the documentation, at ${String(width)} pixels`, async ({
        page
      }) => {
        test.skip(skipOtherProjects(page, width), 'another project’s width')
        test.setTimeout(90_000)
        await setWidth(page, width)
        const heading = (name: string): Locator => page.getByRole('heading', { level: 2, name, exact: true })

        for (const from of [`/${language}`, `/${language}/docs`]) {
          await page.goto(from)
          await choose(page, language, 'pricing')
          await expect(page).toHaveURL(`/${language}/plans`)

          await page.goto(from)
          await choose(page, language, 'docs')
          await expect(page).toHaveURL(`/${language}/docs`)

          // The two sections open the landing page with the heading in sight, also from another page
          await page.goto(from)
          await choose(page, language, 'how')
          await expect(page).toHaveURL(`/${language}#how`)
          await expect(heading(words.Landing.how.title)).toBeInViewport()

          await page.goto(from)
          await choose(page, language, 'useCases')
          await expect(page).toHaveURL(`/${language}#examples`)
          await expect(heading(words.Landing.examples.title)).toBeInViewport()
        }
      })
    }

    test('leads "Sign in" and "Sign up" to their pages, with "Sign up" in the menu on a phone', async ({ page }) => {
      await page.goto(`/${language}`)
      const header = headerOf(page)
      if (widthOf(page) < ROOM) {
        await expect(header.getByRole('link', { name: words.Site.nav.signUp })).toHaveCount(0)
        await header.getByRole('button', { name: words.Site.nav.menu }).click()
        await page.getByRole('menuitem', { name: words.Site.nav.signUp, exact: true }).click()
      } else {
        await header.getByRole('link', { name: words.Site.nav.signUp, exact: true }).click()
      }
      await expect(page).toHaveURL(`/${language}/sign-up`)

      await page.goto(`/${language}`)
      await header.getByRole('link', { name: words.Site.nav.signIn, exact: true }).click()
      await expect(page).toHaveURL(`/${language}/sign-in`)
    })
  })
}

test.describe('the header of the website for a person who is signed in and on the open page', () => {
  test('shows "Cabinet" to a person who is signed in, and neither of the ways in', async ({ page }) => {
    await signedInAccount(page, 'en')
    await page.goto('/en')

    const header = headerOf(page)
    await expect(header.getByRole('link', { name: 'Cabinet' })).toHaveAttribute('href', '/en/app')
    await expect(header.getByRole('link', { name: 'Sign in' })).toHaveCount(0)
    await expect(header.getByRole('link', { name: 'Sign up' })).toHaveCount(0)
    expect(await scrollOverflow(page)).toBeLessThanOrEqual(0)
  })

  for (const language of ['de', 'fr'] as const) {
    test(`keeps the header one row with "Cabinet" in ${language}, the longest of its words`, async ({ page }) => {
      await signedInAccount(page, language)
      for (const width of WIDTHS.filter((width) => !skipOtherProjects(page, width))) {
        await setWidth(page, width)
        await page.goto(`/${language}`)
        await expectOneRow(page, headerOf(page).getByRole('link', { name: messages[language].Site.cabinet }))
      }
    })
  }

  test('marks the entry of the open page, and tells whether a menu is open', async ({ page }) => {
    await setWidth(page, widthOf(page) < ROOM ? widthOf(page) : 1280)
    await page.goto('/en/docs')
    // Found by its tag: an open menu hides the rest of the page, the banner with it, from the accessibility tree
    const header = page.locator('header')
    if (!hasNavigation(page)) {
      const menu = header.locator('button[aria-label="Menu"]')
      await expect(menu).toHaveAttribute('aria-expanded', 'false')
      await menu.click()
      await expect(menu).toHaveAttribute('aria-expanded', 'true')
      await expect(page.getByRole('menuitem', { name: 'Documentation' })).toHaveAttribute('aria-current', 'page')
      await page.keyboard.press('Escape')
      await expect(menu).toHaveAttribute('aria-expanded', 'false')
      return
    }
    await expect(header.getByRole('link', { name: 'Documentation' })).toHaveAttribute('aria-current', 'page')
    await expect(header.getByRole('link', { name: 'Pricing' })).not.toHaveAttribute('aria-current', 'page')
    const services = header.locator('nav button[aria-haspopup="menu"]')
    await expect(services).toHaveAttribute('aria-expanded', 'false')
    await services.focus()
    await page.keyboard.press('Enter')
    await expect(services).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('menuitem').first()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(services).toHaveAttribute('aria-expanded', 'false')
    await expect(services).toBeFocused()
  })
})
