import { expect, test } from '@playwright/test'
import { DOC_PAGES } from '../src/lib/site/doc-pages'
import type { Language } from './support/account'
import { SEARCH_CONSOLE_CODE, SEARCH_ORIGIN, SITE_URL, SUPPORT_SITE_URL } from './support/ports'

// The sitemap and robots.txt (task 14.13, Q26). The site of the other specs has no address for the search engines, as a development
// environment (19.5): it disallows everything and lists nothing. A second web server of the same build has the address and the token of
// Search Console (playwright.config.ts).
const LANGUAGES = ['uk', 'en'] as const satisfies readonly Language[]

test.describe('a site with no address for the search engines', () => {
  test('disallows everything in robots.txt and lists no page', async ({ request }) => {
    const robots = await request.get(`${SITE_URL}/robots.txt`)
    expect(robots.ok()).toBe(true)
    expect((await robots.text()).trim()).toBe('User-Agent: *\nDisallow: /')

    const sitemap = await request.get(`${SITE_URL}/sitemap.xml`)
    expect(sitemap.ok()).toBe(true)
    expect(await sitemap.text()).not.toContain('<loc>')
  })

  test('has no verification tag on its pages', async ({ page }) => {
    await page.goto(`${SITE_URL}/uk`)
    await expect(page.locator('meta[name="google-site-verification"]')).toHaveCount(0)
  })
})

test.describe('a site with its address for the search engines', () => {
  test('names the sitemap in robots.txt and keeps the engines out of the private pages', async ({ request }) => {
    const text = await (await request.get(`${SUPPORT_SITE_URL}/robots.txt`)).text()

    expect(text).toContain(`Sitemap: ${SEARCH_ORIGIN}/sitemap.xml`)
    expect(text).toContain('Allow: /')
    for (const language of LANGUAGES) {
      for (const path of ['app', 'admin', 'sign-in', 'sign-up'])
        expect(text).toContain(`Disallow: /${language}/${path}\n`)
    }
  })

  test('lists every public page in both languages, each of which the site serves', async ({ request }) => {
    const xml = await (await request.get(`${SUPPORT_SITE_URL}/sitemap.xml`)).text()
    const addresses = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1] ?? '')

    expect(addresses).toEqual(
      expect.arrayContaining(
        LANGUAGES.flatMap((language) => [
          `${SEARCH_ORIGIN}/${language}`,
          `${SEARCH_ORIGIN}/${language}/terms`,
          `${SEARCH_ORIGIN}/${language}/plans`,
          `${SEARCH_ORIGIN}/${language}/docs`,
          ...DOC_PAGES.map((page) => `${SEARCH_ORIGIN}/${language}/docs/${page}`)
        ])
      )
    )
    for (const language of ['ru', 'fr', 'de', 'pl'])
      expect(addresses).toEqual(
        expect.arrayContaining([
          `${SEARCH_ORIGIN}/${language}`,
          `${SEARCH_ORIGIN}/${language}/terms`,
          ...DOC_PAGES.map((page) => `${SEARCH_ORIGIN}/${language}/docs/${page}`)
        ])
      )
    expect(xml).toContain(`hreflang="en" href="${SEARCH_ORIGIN}/en/privacy"`)
    // French, German and Polish are in it since task 26.7, each naming the others
    expect(xml).toMatch(/hreflang="fr" href="[^"]+\/fr\/privacy"/)
    expect(xml).toMatch(/hreflang="de" href="[^"]+\/de\/privacy"/)
    expect(xml).toMatch(/hreflang="pl" href="[^"]+\/pl\/privacy"/)
    for (const address of addresses) {
      expect(address.startsWith(`${SEARCH_ORIGIN}/`)).toBe(true)
      const page = await request.get(`${SUPPORT_SITE_URL}${address.slice(SEARCH_ORIGIN.length)}`)
      expect(page.status(), address).toBe(200)
    }
  })

  for (const language of LANGUAGES) {
    test(`gives the verification tag of Search Console on a page in ${language}`, async ({ page }) => {
      await page.goto(`${SUPPORT_SITE_URL}/${language}`)
      await expect(page.locator('meta[name="google-site-verification"]')).toHaveAttribute(
        'content',
        SEARCH_CONSOLE_CODE
      )
    })
  }
})
