import { MAX_QUERIES_OF_A_TOPIC, MAX_SEARCH_QUERY_LENGTH } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { CriteriaProblems } from '@/lib/bots/criteria-problems'

/** The text of what is wrong with a field, or nothing. */
export type ErrorOf = (field: string) => string | undefined

/** The texts of the problems of the criteria, in the language of the page. */
export function useProblemText(problems: CriteriaProblems): ErrorOf {
  const t = useTranslations('Bots.criteria.problem')
  return (field) => {
    const problem = problems[field]
    if (problem === undefined) return undefined
    return t(problem.kind, {
      line: problem.line ?? 0,
      queries: MAX_QUERIES_OF_A_TOPIC,
      length: MAX_SEARCH_QUERY_LENGTH
    })
  }
}
