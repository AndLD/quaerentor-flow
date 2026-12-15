import { LOCALES } from '@/i18n/locales'

// Only the scheme's and the host's shape matters to the check, never the host: any origin that is not this one means the path was not local
const ORIGIN = 'http://local.invalid'

const LOCALE_PREFIX = new RegExp(`^/(${LOCALES.join('|')})(?=/|\\?|$)`)

/** What browsers read as another host. */
const OTHER_HOST = /^\/[/\\]/

/**
 * The path to go to after the sign-in, without its language, or nothing when `raw` is not a path of this site. It is read as a browser reads
 * it, which drops tabs and line breaks and resolves `..`, and what comes out is checked again: `/<tab>/example.com`, `/app/..//example.com`
 * and `/uk//example.com` would all become an address of another host.
 */
export function localPathOf(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined || !raw.startsWith('/') || !URL.canParse(raw, ORIGIN)) return null
  const url = new URL(raw, ORIGIN)
  if (url.origin !== ORIGIN) return null
  const withoutLanguage = `${url.pathname}${url.search}`.replace(LOCALE_PREFIX, '')
  const path = withoutLanguage.startsWith('/') ? withoutLanguage : `/${withoutLanguage}`
  return OTHER_HOST.test(path) ? null : path
}
