import { libraryLandingSchema, type PublicBotCard } from '@quaerentor/contracts'
import { cache } from 'react'
import { readWebEnvironment } from '@/environment'

/** How long the server keeps the bots of the landing page: a bot that an admin marks, or that stops being public, shows or leaves within this time. */
const KEPT_SECONDS = 60

/** How long the API has to answer, so that the landing page is never slower for it than for its words. */
const ANSWER_MS = 2000

/**
 * The bots that an admin marked for the landing page and that are public now, asked of the API with no cookie (the same for every visitor) and kept
 * for a minute (task 25.8). An API that does not answer in time, or answers what is not the list, is no bots: the page then shows its samples as before.
 */
export const readLandingBots = cache(async (): Promise<readonly PublicBotCard[]> => {
  try {
    const response = await fetch(`${readWebEnvironment().API_URL}/bots-library/landing`, {
      next: { revalidate: KEPT_SECONDS },
      signal: AbortSignal.timeout(ANSWER_MS)
    })
    if (!response.ok) return []
    const landing = libraryLandingSchema.safeParse(await response.json())
    return landing.success ? landing.data.cards : []
  } catch {
    return []
  }
})
