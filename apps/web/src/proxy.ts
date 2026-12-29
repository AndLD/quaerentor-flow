import { MAINTENANCE_STATUS, SESSION_COOKIE } from '@quaerentor/contracts'
import { NextRequest, NextResponse } from 'next/server'
import createMiddleware from 'next-intl/middleware'
import { withoutRussianPreference } from './i18n/browser-language'
import { LOCALES, type Locale } from './i18n/locales'
import { routing } from './i18n/routing'
import { isInvitePath } from './lib/readers/invite-path'
import { AREA_PATH } from './lib/session/areas'
import { isOpenDuringMaintenance, MAINTENANCE_PATH, readMaintenance } from './lib/site/maintenance'

const withLanguage = createMiddleware(routing)

const AREAS: readonly string[] = Object.values(AREA_PATH)

/** The language and the path after it of a page of the cabinet or of the admin area, or nothing for any other page. */
function areaPageOf(pathname: string): { locale: Locale; path: string } | null {
  const locale = LOCALES.find((known) => pathname.startsWith(`/${known}/`))
  if (locale === undefined) return null
  const path = pathname.slice(locale.length + 1)
  return AREAS.some((area) => path === area || path.startsWith(`${area}/`)) ? { locale, path } : null
}

/** The language and the path after it of any page, or nothing for an address with no language. */
function pageOf(pathname: string): { locale: Locale; path: string } | null {
  const locale = LOCALES.find((known) => pathname === `/${known}` || pathname.startsWith(`/${known}/`))
  return locale === undefined ? null : { locale, path: pathname.slice(locale.length + 1) || '/' }
}

/** How long a browser waits before it asks again while the website is under maintenance. */
const RETRY_AFTER_SECONDS = '300'

/**
 * While the website is under maintenance (task 14.6) every page shows the maintenance page, with the status 503 that tells the search engines
 * to come back: but the admin area and the sign-in, so that an admin gets in to end it.
 */
async function maintenanceResponse(request: NextRequest): Promise<NextResponse | null> {
  const page = pageOf(request.nextUrl.pathname)
  if (page === null || isOpenDuringMaintenance(page.path)) return null
  if ((await readMaintenance()).status !== MAINTENANCE_STATUS.Active) return null
  const url = request.nextUrl.clone()
  url.pathname = `/${page.locale}${MAINTENANCE_PATH}`
  url.search = ''
  return NextResponse.rewrite(url, {
    status: 503,
    headers: { 'Retry-After': RETRY_AFTER_SECONDS, 'Cache-Control': 'no-store' }
  })
}

/**
 * A visitor with no session goes to the sign-in page, which sends them back when they are in. This looks at the cookie only: the layouts of the
 * areas ask the API whether it still holds (record 0007), and the API decides every request again.
 */
export default async function proxy(request: NextRequest): Promise<NextResponse> {
  const closed = await maintenanceResponse(request)
  if (closed !== null) return closed
  const { pathname, search } = request.nextUrl
  // The page of an invitation is in the link's language, which its address names whatever the browser says, and its visit saves no choice of language,
  // as the middleware of the languages would (task 27.5): it goes by as it is
  if (isInvitePath(pathname)) return NextResponse.next()
  const page = areaPageOf(pathname)
  if (page !== null && !request.cookies.get(SESSION_COOKIE)?.value) {
    const url = request.nextUrl.clone()
    url.pathname = `/${page.locale}/sign-in`
    url.search = ''
    url.searchParams.set('next', `${page.path}${search}`)
    return NextResponse.redirect(url)
  }
  // The language the person chose (the saved one) comes first; failing that, the browser's, in which Russian counts as Ukrainian
  return withLanguage(new NextRequest(request, { headers: withoutRussianPreference(request.headers) }))
}

// The API (/api), the health checks, Next.js' own files and files with an extension are not pages
export const config = { matcher: ['/((?!api|health|ready|_next|.*\\..*).*)'] }
