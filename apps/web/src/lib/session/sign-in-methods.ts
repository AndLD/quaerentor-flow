import type { SignInMethods } from '@quaerentor/contracts'
import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'

const NONE: SignInMethods = { google: false }

/** The ways of signing in besides a password that the API has; none when it does not say, so that the pages still offer the password. */
export async function readSignInMethods(): Promise<SignInMethods> {
  try {
    const api = createApiClient({ baseUrl: readWebEnvironment().API_URL, cache: 'no-store' })
    const { data } = await api.GET('/session/methods')
    return data ?? NONE
  } catch {
    return NONE
  }
}
