import type { Messages } from './messages'

/** The namespaces of the pages of content that an admin can hide: the social project's, and the bots library's (its page, the link of its headers). */
const HIDDEN_NAMESPACES = ['SocialProject', 'BotsLibrary'] as const
/** The cards of the landing page that lead to that content. */
const HIDDEN_CARDS = ['social', 'library'] as const

/** The texts of the header's search entries (I-246): the server cuts the list and sends the texts of what a user may open, so the browser is sent no entry of the others. */
const SERVER_ONLY_NAMESPACES = ['Finder'] as const

const without = <T extends object>(source: T, names: readonly string[]): T =>
  Object.fromEntries(Object.entries(source).filter(([key]) => !names.includes(key))) as T

/**
 * What a browser is sent of the messages: all of them but the words of content that an admin can hide (task 14.14), which only the server reads
 * when it renders the content for those who may see it. Otherwise every page, the not-found page included, would carry them to a visitor.
 */
export function clientMessages(all: Messages): Messages {
  const kept = without(all, [...HIDDEN_NAMESPACES, ...SERVER_ONLY_NAMESPACES])
  return { ...kept, Landing: { ...all.Landing, more: without(all.Landing.more, HIDDEN_CARDS) } }
}
