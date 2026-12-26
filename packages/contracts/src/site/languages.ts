/** The languages of the website, as the web app has them (record 0007). */
// Task 26.5 widens this list, and every schema and editor that names it, to the six languages of the website (26.1 left them as they were).
export const SITE_LANGUAGES = ['uk', 'en', 'ru'] as const

export type SiteLanguage = (typeof SITE_LANGUAGES)[number]
