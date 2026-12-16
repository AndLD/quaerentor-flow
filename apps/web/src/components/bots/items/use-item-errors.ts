import { useTranslations } from 'next-intl'
import type { ItemProblem, ItemProblems } from '@/lib/bots/items-draft'

/** The text of the problem of one part of what a component shows, or nothing. */
export type PartError = (part: ItemProblem) => string | undefined

/** The errors of the parts below a place, such as an item's request. */
export function useItemErrors(problems: ItemProblems): (place: string) => PartError {
  const t = useTranslations('Bots.items.problem')
  return (place) => (part) => {
    const problem = problems[`${place}.${part}`]
    return problem && t(problem)
  }
}
