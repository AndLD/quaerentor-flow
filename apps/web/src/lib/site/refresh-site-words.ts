'use server'

import { updateTag } from 'next/cache'
import { createServerApi } from '@/lib/api/server-client'
import { SITE_WORDS_TAG } from './site-words'

/**
 * Ends the server's kept copy of the landing page's words, so that a save in the admin area shows at once (task 14.10). Only an admin who may edit
 * the content can: the API is asked for what they edit, and refuses everyone else, who then end nothing.
 */
export async function refreshSiteWords(): Promise<boolean> {
  const api = await createServerApi()
  const { response } = await api.GET('/admin/site-content')
  if (!response.ok) return false
  updateTag(SITE_WORDS_TAG)
  return true
}
