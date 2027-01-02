import { reportContextSchema } from '@quaerentor/contracts'

/** The page the form leads back to when it was opened from none. */
const OWN_PAGE = '/app/reports'

/**
 * The path of the page a report is about, from the address the link of "Report a problem" carries: a path of the cabinet, with no language, no query and no
 * address, else the list of reports. Nothing of what a person put in a link reaches a report but a path that the contract accepts.
 */
export function reportPageOf(raw: string | undefined): string {
  const candidate = raw?.split(/[?#]/, 1)[0] ?? ''
  if (!candidate.startsWith('/') || candidate.startsWith('//')) return OWN_PAGE
  return reportContextSchema.shape.page.safeParse(candidate).success ? candidate : OWN_PAGE
}

/** A system that a user agent names, in the words people use. */
const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/Windows/i, 'Windows'],
  [/Android/i, 'Android'],
  [/iPhone|iPad|iPod/i, 'iOS'],
  [/Mac OS X|Macintosh/i, 'macOS'],
  [/CrOS/i, 'ChromeOS'],
  [/Linux/i, 'Linux']
]

/** A browser that a user agent names, with the pattern of its version; the first that fits (Edge and Opera carry Chrome's name too, so they come first). */
const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/Edg(?:e|A|iOS)?\/(\d+)/, 'Edge'],
  [/OPR\/(\d+)/, 'Opera'],
  [/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'],
  [/(?:Chrome|CriOS)\/(\d+)/, 'Chrome'],
  [/Version\/(\d+).*Safari/, 'Safari']
]

/** The browser and the system of a user agent as a few words, such as "Firefox 131 on Linux", which is all the report keeps of it. */
export function browserOf(userAgent: string): string {
  const browser = BROWSERS.flatMap(([pattern, name]) => {
    const version = pattern.exec(userAgent)?.[1]
    return version === undefined ? [] : [`${name} ${version}`]
  })[0]
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1]
  if (browser === undefined && system === undefined) return ''
  return [browser ?? 'Browser', system === undefined ? '' : `on ${system}`].filter(Boolean).join(' ')
}
