import type { Messages } from './messages'

/** The namespaces of the pages of content that an admin can hide: the social project's, and the bots library's (its page, the link of its headers). */
const HIDDEN_NAMESPACES = ['SocialProject', 'BotsLibrary'] as const
/** The cards of the landing page that lead to that content. */
const HIDDEN_CARDS = ['social', 'library'] as const

const without = <T extends object>(source: T, names: readonly string[]): T =>
  Object.fromEntries(Object.entries(source).filter(([key]) => !names.includes(key))) as T

/**
 * What a browser is sent of the messages: all of them but the words of content that an admin can hide (task 14.14), which only the server reads
 * when it renders the content for those who may see it. Otherwise every page, the not-found page included, would carry them to a visitor.
 */
export function clientMessages(all: Messages): Messages {
  const kept = without(all, HIDDEN_NAMESPACES)
  return { ...kept, Landing: { ...all.Landing, more: without(all.Landing.more, HIDDEN_CARDS) } }
}
