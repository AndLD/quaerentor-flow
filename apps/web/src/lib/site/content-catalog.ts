import { CONTENT_KEY, type ContentKey } from '@quaerentor/contracts'
import type { Locale } from '@/i18n/locales'
import { contentOf, type LanguageOfOlderContent, olderLanguageOf } from './language-content'

// The public content that an admin can make visible or hide (task 14.14), as the website knows it. Only server code imports this module: what
// names hidden content (its path, its name, its description) is in no chunk that a visitor's browser loads. The API knows the keys alone.

/** Whether an entry is a page of its own or a section of another page. */
export const CONTENT_KIND = { Page: 'page', Section: 'section' } as const

export type ContentKind = (typeof CONTENT_KIND)[keyof typeof CONTENT_KIND]

export interface ContentEntry {
  readonly key: ContentKey
  readonly kind: ContentKind
  /** The path of the page, or of the page the section is on, without its language. */
  readonly path: string
  /** In the languages written here: French, German and Polish keep theirs in `language-content`, and the others see English. */
  readonly name: Readonly<Record<LanguageOfOlderContent, string>>
  readonly description: Readonly<Record<LanguageOfOlderContent, string>>
}

/**
 * The entries by key: one each, and a key without its entry does not compile. A later page or section joins with one key of the contracts and
 * one entry here. An entry that no admin switched on is hidden, so a deployment never publishes anything by itself.
 */
const ENTRIES: Readonly<Record<ContentKey, ContentEntry>> = {
  [CONTENT_KEY.SocialProject]: {
    key: CONTENT_KEY.SocialProject,
    kind: CONTENT_KIND.Page,
    path: '/social-project',
    name: { uk: 'Сторінка соціального проєкту', en: 'The social project’s page', ru: 'Страница социального проекта' },
    description: {
      uk: 'Сторінка про соціальний проєкт, якому допомагає сервіс, і картка на головній сторінці, що веде до неї.',
      en: 'The page of the social project that the service helps, and the card of the landing page that leads to it.',
      ru: 'Страница о социальном проекте, которому помогает сервис, и карточка на главной странице, которая ведёт к ней.'
    }
  },
  [CONTENT_KEY.BotsLibrary]: {
    key: CONTENT_KEY.BotsLibrary,
    kind: CONTENT_KIND.Page,
    path: '/bots-library',
    name: { uk: 'Бібліотека ботів', en: 'The bots library', ru: 'Библиотека ботов' },
    description: {
      uk: 'Публічна сторінка з ботами, яких показали користувачі, сторінка кожного бота та посилання на бібліотеку в шапках, меню й на головній сторінці.',
      en: 'The public page of the bots that users share, the page of each bot, and the links to the library in the headers, the menu and the landing page.',
      ru: 'Публичная страница с ботами, которых показали пользователи, страница каждого бота и ссылки на библиотеку в шапках, меню и на главной странице.'
    }
  }
}

/** The catalog, in the order the admin area lists it. */
export const CONTENT_CATALOG: readonly ContentEntry[] = Object.values(ENTRIES)

/** The entry of a key. */
export const contentEntryOf = (key: ContentKey): ContentEntry => ENTRIES[key]

/** The path of the page of an entry. */
export const contentPathOf = (key: ContentKey): string => ENTRIES[key].path

/** The name of an entry in a language, as the admin area lists it: the language's own, else English. */
export const contentNameOf = (entry: ContentEntry, locale: Locale): string =>
  contentOf(locale)?.catalog[entry.key]?.name ?? entry.name[olderLanguageOf(locale)]

/** The description of an entry in a language, as the admin area lists it: the language's own, else English. */
export const contentDescriptionOf = (entry: ContentEntry, locale: Locale): string =>
  contentOf(locale)?.catalog[entry.key]?.description ?? entry.description[olderLanguageOf(locale)]
