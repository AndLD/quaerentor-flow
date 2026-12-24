import { SITE_TEXT_SCOPE, type SiteQuestion, type SiteTextScope } from '@quaerentor/contracts'
import type { TextSection } from '@/components/admin/website/texts-editor'
import { LOCALES } from '@/i18n/locales'
import { messages } from '@/i18n/messages'
import { QUESTIONS } from './pages'
import { textsOf } from './site-texts'

/** The messages an admin may set, by group: the whole landing page's namespace but its questions (a list of their own), the lead of the site, and the social project's page. */
const EDITABLE: Readonly<
  Record<SiteTextScope, { readonly prefixes: readonly string[]; readonly except: readonly string[] }>
> = {
  [SITE_TEXT_SCOPE.Landing]: {
    prefixes: ['Landing', 'Site.lead'],
    except: ['Landing.questions', 'Landing.more.social']
  },
  [SITE_TEXT_SCOPE.SocialProject]: { prefixes: ['SocialProject'], except: [] }
}

const PREFIX_OF_SECTION = 2

/** The name of the section of a key: its first two words, so that the texts of a block of a page are together (`Landing.how`); a key of fewer words is a section of its own. */
const sectionOf = (key: string): string => key.split('.').slice(0, PREFIX_OF_SECTION).join('.')

/** The texts of a group with the words the web app ships with, in sections in the order of the messages. */
export function editableSections(scope: SiteTextScope): readonly TextSection[] {
  const { prefixes, except } = EDITABLE[scope]
  const uk = textsOf(messages.uk, prefixes)
  const en = textsOf(messages.en, prefixes)
  const ru = textsOf(messages.ru, prefixes)
  const sections = new Map<string, { key: string; shipped: { uk: string; en: string; ru: string } }[]>()
  for (const [key, shipped] of uk) {
    if (except.some((prefix) => key.startsWith(`${prefix}.`))) continue
    const section = sectionOf(key)
    sections.set(section, [
      ...(sections.get(section) ?? []),
      { key, shipped: { uk: shipped, en: en.get(key) ?? shipped, ru: ru.get(key) ?? shipped } }
    ])
  }
  return [...sections].map(([name, entries]) => ({ name, entries }))
}

/** The questions and answers the web app ships with, the list the editor starts from while an admin has saved none. */
export function shippedQuestions(): readonly SiteQuestion[] {
  const text = (
    language: (typeof LOCALES)[number],
    id: (typeof QUESTIONS)[number],
    part: 'question' | 'answer'
  ): string => messages[language].Landing.questions[id][part]
  const both = (id: (typeof QUESTIONS)[number], part: 'question' | 'answer'): SiteQuestion['question'] => ({
    uk: text('uk', id, part),
    en: text('en', id, part),
    ru: text('ru', id, part)
  })
  return QUESTIONS.map((id) => ({ question: both(id, 'question'), answer: both(id, 'answer') }))
}
