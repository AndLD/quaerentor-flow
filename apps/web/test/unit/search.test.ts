/** @jest-environment node */
import robots from '../../src/app/robots'
import sitemap from '../../src/app/sitemap'
import { LOCALES } from '../../src/i18n/locales'
import { DOC_PAGES } from '../../src/lib/site/docs'
import { SITEMAP_PATHS } from '../../src/lib/site/pages'
import { readSearchSettings, robotsOf, sitemapOf } from '../../src/lib/site/search'

jest.mock('next/server', () => ({ connection: () => Promise.resolve() }))
// The sitemap route asks the API which content is visible: none here
jest.mock('../../src/lib/site/content', () => ({ readVisibleContentPaths: () => Promise.resolve([]) }))

const ORIGIN = 'https://flow.example.test'
const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-AB'

function restore(name: string, value: string | undefined): void {
  if (value === undefined) Reflect.deleteProperty(process.env, name)
  else process.env[name] = value
}

describe('the search engines (task 14.13)', () => {
  const saved = { origin: process.env['SITE_ORIGIN'], token: process.env['SEARCH_CONSOLE_CODE'] }

  afterEach(() => {
    restore('SITE_ORIGIN', saved.origin)
    restore('SEARCH_CONSOLE_CODE', saved.token)
  })

  describe('the settings', () => {
    it('are none without the address, whatever the token is', async () => {
      delete process.env['SITE_ORIGIN']
      process.env['SEARCH_CONSOLE_CODE'] = TOKEN

      await expect(readSearchSettings()).resolves.toBeNull()
    })

    it('are the address, and the token when there is one', async () => {
      process.env['SITE_ORIGIN'] = ORIGIN
      delete process.env['SEARCH_CONSOLE_CODE']
      await expect(readSearchSettings()).resolves.toEqual({ origin: ORIGIN, token: null })

      process.env['SEARCH_CONSOLE_CODE'] = TOKEN
      await expect(readSearchSettings()).resolves.toEqual({ origin: ORIGIN, token: TOKEN })
    })
  })

  describe('robots.txt', () => {
    it('disallows everything while the site has no address', () => {
      expect(robotsOf(null)).toEqual({ rules: { userAgent: '*', disallow: '/' } })
    })

    it('lets the engines into the public pages, keeps them out of the private ones in each language, and names the sitemap', () => {
      const robots = robotsOf({ origin: ORIGIN, token: null })

      expect(robots.sitemap).toBe(`${ORIGIN}/sitemap.xml`)
      const rules = robots.rules as { allow: string; disallow: string[] }
      expect(rules.allow).toBe('/')
      expect(rules.disallow).toContain('/api/')
      for (const locale of LOCALES) {
        for (const area of ['app', 'admin', 'sign-up', 'sign-in', 'waiting']) {
          expect(rules.disallow).toContain(`/${locale}/${area}`)
        }
      }
    })

    it('never disallows a page of the sitemap', () => {
      const rules = robotsOf({ origin: ORIGIN, token: null }).rules as { disallow: string[] }
      for (const entry of sitemapOf({ origin: ORIGIN, token: null })) {
        const path = new URL(entry.url).pathname
        expect(rules.disallow.some((blocked) => path.startsWith(blocked))).toBe(false)
      }
    })
  })

  describe('the sitemap', () => {
    it('is empty while the site has no address', () => {
      expect(sitemapOf(null)).toEqual([])
    })

    it('holds the documentation and each of its pages in both languages, from the list of the pages', () => {
      const urls = sitemapOf({ origin: ORIGIN, token: null }).map((entry) => entry.url)

      expect(DOC_PAGES.length).toBeGreaterThan(0)
      for (const locale of LOCALES) {
        expect(urls).toContain(`${ORIGIN}/${locale}/docs`)
        for (const page of DOC_PAGES) expect(urls).toContain(`${ORIGIN}/${locale}/docs/${page}`)
      }
    })

    it('holds each public page in both languages, each naming the other', () => {
      const entries = sitemapOf({ origin: ORIGIN, token: null })

      expect(entries).toHaveLength(SITEMAP_PATHS.length * LOCALES.length)
      expect(entries.map((entry) => entry.url)).toEqual(
        expect.arrayContaining([
          `${ORIGIN}/uk`,
          `${ORIGIN}/en`,
          `${ORIGIN}/uk/terms`,
          `${ORIGIN}/en/privacy`,
          `${ORIGIN}/en/plans`
        ])
      )
      expect(entries.find((entry) => entry.url === `${ORIGIN}/en/terms`)?.alternates?.languages).toEqual({
        uk: `${ORIGIN}/uk/terms`,
        en: `${ORIGIN}/en/terms`,
        ru: `${ORIGIN}/ru/terms`,
        fr: `${ORIGIN}/fr/terms`,
        de: `${ORIGIN}/de/terms`,
        pl: `${ORIGIN}/pl/terms`
      })
    })
  })
})

describe('the routes of the sitemap and of robots.txt', () => {
  const saved = process.env['SITE_ORIGIN']

  afterEach(() => {
    restore('SITE_ORIGIN', saved)
  })

  it('answer from the settings of the request', async () => {
    process.env['SITE_ORIGIN'] = ORIGIN

    await expect(robots()).resolves.toMatchObject({ sitemap: `${ORIGIN}/sitemap.xml` })
    await expect(sitemap()).resolves.toContainEqual(expect.objectContaining({ url: `${ORIGIN}/en` }))

    restore('SITE_ORIGIN', undefined)
    await expect(robots()).resolves.toEqual({ rules: { userAgent: '*', disallow: '/' } })
    await expect(sitemap()).resolves.toEqual([])
  })
})
