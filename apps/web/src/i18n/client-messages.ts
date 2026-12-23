import type { Messages } from './messages'

/** The namespace of the page of the social project, and the card of the landing page that leads to it: words of content that an admin can hide. */
const HIDDEN_NAMESPACE = 'SocialProject'
const HIDDEN_CARD = 'social'

const without = <T extends object>(source: T, name: string): T =>
  Object.fromEntries(Object.entries(source).filter(([key]) => key !== name)) as T

/**
 * What a browser is sent of the messages: all of them but the words of content that an admin can hide (task 14.14), which only the server reads
 * when it renders the content for those who may see it. Otherwise every page, the not-found page included, would carry them to a visitor.
 */
export function clientMessages(all: Messages): Messages {
  const kept = without(all, HIDDEN_NAMESPACE)
  return { ...kept, Landing: { ...all.Landing, more: without(all.Landing.more, HIDDEN_CARD) } }
}
