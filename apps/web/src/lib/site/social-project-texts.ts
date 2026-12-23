import { createTranslator } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import { LOCALES } from '@/i18n/locales'
import { withSiteTexts } from './site-texts'
import { readSocialProjectWords } from './site-words'

/**
 * The translator of the social project's page: its messages, with the texts that an admin set (task 14.10). They are read at every request with
 * the visitor's cookie and told to those who may open the page only, so a page that shows to the visitor has them and no other does.
 */
export async function socialProjectTranslator(): Promise<
  ReturnType<typeof createTranslator<Awaited<ReturnType<typeof getMessages>>, 'SocialProject'>>
> {
  const [locale, messages, { texts }] = await Promise.all([getLocale(), getMessages(), readSocialProjectWords()])
  const language = LOCALES.find((known) => known === locale) ?? LOCALES[0]
  return createTranslator({ locale, messages: withSiteTexts(messages, texts, language), namespace: 'SocialProject' })
}
