/** The languages of the website, as the web app has them (record 0007). */
export const SITE_LANGUAGES = ['uk', 'en', 'ru'] as const

export type SiteLanguage = (typeof SITE_LANGUAGES)[number]
