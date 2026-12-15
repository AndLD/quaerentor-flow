import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'

/** Whether a new person may sign up now, asked of the API on the server; an API that does not say leaves the form, which it refuses itself. */
export async function isSignUpOpen(): Promise<boolean> {
  try {
    const api = createApiClient({ baseUrl: readWebEnvironment().API_URL, cache: 'no-store' })
    const { data } = await api.GET('/sign-up/status')
    return data?.open ?? true
  } catch {
    return true
  }
}
