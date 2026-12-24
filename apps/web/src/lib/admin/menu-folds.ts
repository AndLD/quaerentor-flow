/** The cookie that keeps which groups of the admin menu the admin folded: a functional record of the browser, set only when they fold or unfold a group, never read by a script of analytics. */
export const ADMIN_MENU_COOKIE = 'admin_menu'

/** A year: the choice stays as the admin left it on the next visit in that browser. */
const FOLDS_SECONDS = 60 * 60 * 24 * 365

/** The keys of the folded groups in a cookie's value; a value that is missing or not ours keeps every group open. */
export function parseFolds(raw: string | undefined): readonly string[] {
  if (raw === undefined) return []
  try {
    return decodeURIComponent(raw)
      .split(',')
      .filter((key) => /^[a-z][a-z-]{0,31}$/.test(key))
      .slice(0, 16)
  } catch {
    return []
  }
}

/** The whole cookie that keeps the folded groups, as `document.cookie` takes it: for the whole site, for a year. */
export function foldsCookie(folded: readonly string[], secure: boolean): string {
  return `${ADMIN_MENU_COOKIE}=${encodeURIComponent(folded.join(','))}; Path=/; Max-Age=${String(FOLDS_SECONDS)}; SameSite=Lax${secure ? '; Secure' : ''}`
}
