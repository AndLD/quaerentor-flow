import { connection } from 'next/server'
import { readWebEnvironment } from '@/environment'

/** The script of Umami's cloud, which measures when only the site's id is set (I-162); the address is the one that its tracking code names. */
export const UMAMI_CLOUD_SCRIPT_URL = 'https://cloud.umami.is/script.js'

/** Where Umami's script is and which site it measures (task 14.12, Q26). */
export interface UmamiSettings {
  readonly scriptUrl: string
  readonly websiteId: string
}

/**
 * Umami's settings, or null while they are not set: nothing is loaded and no notice beyond the essential one is needed. They are read at every
 * request, never at the build, so that setting them needs a deployment of the setting alone and no new build of the image.
 */
export async function readUmami(): Promise<UmamiSettings | null> {
  await connection()
  const { UMAMI_SCRIPT_URL: scriptUrl, UMAMI_WEBSITE_ID: websiteId } = readWebEnvironment()
  return websiteId === undefined ? null : { scriptUrl: scriptUrl ?? UMAMI_CLOUD_SCRIPT_URL, websiteId }
}

/** The page of the site's own statistics, in the Umami that serves the script: its address is the script's and the site's id (an admin's link). */
export function umamiDashboardUrl({ scriptUrl, websiteId }: UmamiSettings): string {
  return `${new URL(scriptUrl).origin}/websites/${websiteId}`
}
