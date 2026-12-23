import * as rootParams from 'next/root-params'
import { hasLocale } from 'next-intl'
import { getRequestConfig } from 'next-intl/server'
import { withSiteTexts } from '@/lib/site/site-texts'
import { readLandingWords } from '@/lib/site/site-words'
import { messages } from './messages'
import { routing } from './routing'

export default getRequestConfig(async () => {
  // The language of the page is the root segment of its address
  const requested = await rootParams.locale()
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale
  // The texts of the landing page that an admin set take the place of the shipped ones (task 14.10)
  const { texts } = await readLandingWords()
  return { locale, messages: withSiteTexts(messages[locale], texts, locale) }
})
