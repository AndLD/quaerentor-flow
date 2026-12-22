import { connection } from 'next/server'
import { readWebEnvironment } from '@/environment'

/**
 * The address of the "Support us" link (task 14.8), or null while it is not set. It is read at every request, never at the build, so that
 * setting it needs a deployment of the setting alone and no new build of the image.
 */
export async function readSupportUrl(): Promise<string | null> {
  await connection()
  return readWebEnvironment().SUPPORT_URL ?? null
}
