import { MAX_ITEM_LIMIT, PROMPT_PLACEHOLDERS } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { PostProblems } from '@/lib/bots/post-problems'

/** Placeholders as a person writes them in a line. */
export const writtenOf = (names: readonly string[]): string => names.map((name) => `{${name}}`).join(', ')

/** The text of what is wrong with a field, or nothing. */
export type PostErrorOf = (field: string) => string | undefined

/** The texts of the problems of a template, in the language of the page. */
export function usePostText(problems: PostProblems): PostErrorOf {
  const t = useTranslations('Bots.post.problem')
  return (field) => {
    const kind = problems[field]
    return kind === undefined ? undefined : t(kind, { names: writtenOf(PROMPT_PLACEHOLDERS), limit: MAX_ITEM_LIMIT })
  }
}
