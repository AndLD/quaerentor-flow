'use server'

import { updateTag } from 'next/cache'
import { createServerApi } from '@/lib/api/server-client'
import { LANDING_BOTS_TAG } from './read-landing-bots'

/**
 * Ends the server's kept copy of the bots of the landing page, so that a mark, a block or a place of an admin shows there at once (task 25.8). Only
 * an admin who may read the bots library can: the API is asked for the list of the marked bots, and refuses everyone else, who then end nothing.
 */
export async function refreshLandingBots(): Promise<boolean> {
  const api = await createServerApi()
  const { response } = await api.POST('/admin/bots-library/search', { body: { show: 'landing' } })
  if (!response.ok) return false
  updateTag(LANDING_BOTS_TAG)
  return true
}
