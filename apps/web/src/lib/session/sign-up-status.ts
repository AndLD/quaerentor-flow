import type { SignUpStatus } from '@quaerentor/contracts'
import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'

/** What a visitor gets when the API does not say: the form, which the API refuses itself while the sign-up is closed. */
const OPEN: SignUpStatus = { open: true, waitingList: false }

/**
 * Whether a new person may sign up now, and whether they would wait for an approval, asked of the API on the server at every request: the
 * sign-up page and the landing page's button follow the admins' switches with no deployment.
 */
export async function readSignUpStatus(): Promise<SignUpStatus> {
  try {
    const api = createApiClient({ baseUrl: readWebEnvironment().API_URL, cache: 'no-store' })
    const { data } = await api.GET('/sign-up/status')
    return data ?? OPEN
  } catch {
    return OPEN
  }
}
