import { z } from 'zod'

import type { FoundItems } from '@quaerentor/kernel'
import { isSectionPage } from '../../domain/section-page.js'
import type { TimeWindow } from '@quaerentor/kernel'

/** The longest snippet kept as the summary of a candidate, in characters (design record 0001). */
export const MAX_SUMMARY_LENGTH = 500

/** The answer of `POST /search` that the adapter reads: the other fields are ignored. */
export const tavilySearchResponseSchema = z.object({
  results: z.array(
    z.object({
      title: z.string(),
      url: z.url(),
      content: z.string(),
      published_date: z.string().nullish()
    })
  )
})

export type TavilyResult = z.infer<typeof tavilySearchResponseSchema>['results'][number]

/**
 * The candidates of the results that were published inside the window. Tavily filters by whole days, so the window is applied here; a result
 * with no publication date, or one that is not a date, is dropped, because it cannot be placed in a window. A result whose link is a section
 * page rather than an article is dropped too (issue I-9).
 */
export function candidatesInWindow(results: readonly TavilyResult[], window: TimeWindow): FoundItems[] {
  const candidates: FoundItems[] = []
  for (const result of results) {
    const publishedAt = result.published_date ? new Date(result.published_date) : undefined
    if (
      publishedAt === undefined ||
      Number.isNaN(publishedAt.getTime()) ||
      publishedAt < window.from ||
      publishedAt >= window.to ||
      isSectionPage(result.url)
    ) {
      continue
    }
    candidates.push({
      title: result.title.trim(),
      link: result.url,
      source: new URL(result.url).hostname,
      summary: result.content.trim().slice(0, MAX_SUMMARY_LENGTH),
      publishedAt
    })
  }
  return candidates
}
