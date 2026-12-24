import { MAX_TAGS_OF_A_BOT, tagKeyOf, tagSchema } from '@quaerentor/contracts'

// What the tags of a bot's settings hold while their user types (task 25.2).

/** What can be wrong with a tag that was typed; the page has a text for each. */
export const TAG_PROBLEM = { Invalid: 'invalid', Repeated: 'repeated', TooMany: 'tooMany' } as const
export type TagProblem = (typeof TAG_PROBLEM)[keyof typeof TAG_PROBLEM]

/** How many suggestions the page shows at once. */
export const MOST_SUGGESTIONS = 12

/** The tags with the one typed added, or what is wrong with it. */
export function withTag(
  tags: readonly string[],
  typed: string
): { readonly tags: readonly string[] } | { readonly problem: TagProblem } {
  const parsed = tagSchema.safeParse(typed)
  if (!parsed.success) return { problem: TAG_PROBLEM.Invalid }
  if (tags.some((tag) => tagKeyOf(tag) === tagKeyOf(parsed.data))) return { problem: TAG_PROBLEM.Repeated }
  if (tags.length >= MAX_TAGS_OF_A_BOT) return { problem: TAG_PROBLEM.TooMany }
  return { tags: [...tags, parsed.data] }
}

/** The suggested tags that the bot does not have yet and that hold what is typed, the most used first. */
export function suggestionsFor(suggested: readonly string[], tags: readonly string[], typed: string): string[] {
  const had = new Set(tags.map(tagKeyOf))
  const part = tagKeyOf(typed)
  return suggested.filter((tag) => !had.has(tagKeyOf(tag)) && tagKeyOf(tag).includes(part)).slice(0, MOST_SUGGESTIONS)
}
