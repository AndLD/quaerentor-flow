import { SESSION_COOKIE } from '@quaerentor/contracts'
import { NextResponse, type NextRequest } from 'next/server'
import createMiddleware from 'next-intl/middleware'
import { LOCALES, type Locale } from './i18n/locales'
import { routing } from './i18n/routing'
import { AREA_PATH } from './lib/session/areas'

const withLanguage = createMiddleware(routing)

const AREAS: readonly string[] = Object.values(AREA_PATH)

/** The language and the path after it of a page of the cabinet or of the admin area, or nothing for any other page. */
function areaPageOf(pathname: string): { locale: Locale; path: string } | null {
  const locale = LOCALES.find((known) => pathname.startsWith(`/${known}/`))
  if (locale === undefined) return null
  const path = pathname.slice(locale.length + 1)
  return AREAS.some((area) => path === area || path.startsWith(`${area}/`)) ? { locale, path } : null
}

/**
 * A visitor with no session goes to the sign-in page, which sends them back when they are in. This looks at the cookie only: the layouts of the
 * areas ask the API whether it still holds (record 0007), and the API decides every request again.
 */
export default function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl
  const page = areaPageOf(pathname)
  if (page !== null && !request.cookies.get(SESSION_COOKIE)?.value) {
    const url = request.nextUrl.clone()
    url.pathname = `/${page.locale}/sign-in`
    url.search = ''
    url.searchParams.set('next', `${page.path}${search}`)
    return NextResponse.redirect(url)
  }
  return withLanguage(request)
}

// The API (/api), the health checks, Next.js' own files and files with an extension are not pages
export const config = { matcher: ['/((?!api|health|ready|_next|.*\\..*).*)'] }
