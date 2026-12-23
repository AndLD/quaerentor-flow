import { CONTENT_CATALOG } from '@quaerentor/contracts'
import type { MetadataRoute } from 'next'
import { connection } from 'next/server'
import { readWebEnvironment } from '@/environment'
import { LOCALES } from '@/i18n/locales'
import { PRIVATE_PATHS, SITEMAP_PATHS } from './pages'

/** What the search engines are told (task 14.13): the site's address, and the token of Search Console's verification when there is one. */
export type SearchSettings = { readonly origin: string; readonly token: string | null }

/**
 * The settings of the search engines, or null while the site is closed to them: the development environment and any deployment without the address.
 * They are read at every request, never at the build, so that a setting needs a deployment of the setting alone.
 */
export async function readSearchSettings(): Promise<SearchSettings | null> {
  await connection()
  const { SITE_ORIGIN: origin, SEARCH_CONSOLE_CODE: token } = readWebEnvironment()
  return origin === undefined ? null : { origin, token: token ?? null }
}

/** The rules of `robots.txt`: everything is closed with no address; with it the public pages are open, the private ones are not, and the sitemap is named. */
export function robotsOf(settings: SearchSettings | null): MetadataRoute.Robots {
  if (settings === null) return { rules: { userAgent: '*', disallow: '/' } }
  const disallow = ['/api/', ...LOCALES.flatMap((locale) => PRIVATE_PATHS.map((path) => `/${locale}${path}`))]
  return { rules: { userAgent: '*', allow: '/', disallow }, sitemap: `${settings.origin}/sitemap.xml` }
}

/** The paths of the public content that an admin can hide: none is in the sitemap unless the API has said that everyone may open it. */
const HIDEABLE_PATHS: ReadonlySet<string> = new Set(CONTENT_CATALOG.map(({ path }) => path))

/**
 * The sitemap: each public page in each language, naming its other languages, so that the engines show each person their own. A page of the
 * content that can be hidden (task 14.14) is listed only when `visibleContent`, the paths that the API told a visitor with no session, names
 * it, whatever else puts it in the list of pages.
 */
export function sitemapOf(
  settings: SearchSettings | null,
  visibleContent: readonly string[] = []
): MetadataRoute.Sitemap {
  if (settings === null) return []
  const addressOf = (locale: string, path: string): string => `${settings.origin}/${locale}${path}`
  const paths = new Set<string>([...SITEMAP_PATHS, ...visibleContent])
  return [...paths]
    .filter((path) => !HIDEABLE_PATHS.has(path) || visibleContent.includes(path))
    .flatMap((path) => {
      const languages = Object.fromEntries(LOCALES.map((locale) => [locale, addressOf(locale, path)]))
      return LOCALES.map((locale) => ({ url: addressOf(locale, path), alternates: { languages } }))
    })
}
