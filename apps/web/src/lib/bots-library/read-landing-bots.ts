import { libraryLandingSchema, type PublicBotCard } from '@quaerentor/contracts'
import { cache } from 'react'
import { readWebEnvironment } from '@/environment'

/** The tag of the kept bots of the landing page: an act of an admin on a bot of the library ends it (`refreshLandingBots`). */
export const LANDING_BOTS_TAG = 'landing-bots'

/** How long the server keeps the bots of the landing page: a bot that stops being public without an admin's act in this app (its user turns it off) leaves within this time; an admin's act ends the copy at once. */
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
      next: { revalidate: KEPT_SECONDS, tags: [LANDING_BOTS_TAG] },
      signal: AbortSignal.timeout(ANSWER_MS)
    })
    if (!response.ok) return []
    const landing = libraryLandingSchema.safeParse(await response.json())
    return landing.success ? landing.data.cards : []
  } catch {
    return []
  }
})
