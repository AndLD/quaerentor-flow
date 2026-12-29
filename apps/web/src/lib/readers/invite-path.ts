import { LOCALES } from '@/i18n/locales'

/** The folder of the page of an invitation (task 27.5), under the language: `/<language>/invite/<code>`. */
export const INVITE_PATH = '/invite'

/** The address of the page of a link, which the admin's page of readers (27.3) and the tests make. */
export const invitePathOf = (language: string, code: string): string => `/${language}${INVITE_PATH}/${code}`

/**
 * Whether an address is the page of an invitation. That page is bare: no footer, no notice of cookies, no measuring, and no saved choice of language
 * made by the visit, since the person who opens it has seen the website never, or have no say in what it is in.
 */
export function isInvitePath(pathname: string): boolean {
  const [, first = '', second = ''] = pathname.split('/')
  return LOCALES.some((locale) => locale === first) && `/${second}` === INVITE_PATH
}
