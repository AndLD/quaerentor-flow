import { type LegalAcceptance, type LegalNotice, LEGAL_VERSIONS, SESSION_COOKIE } from '@quaerentor/contracts'
import { cookies } from 'next/headers'
import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'

/** What the page says when the API does not answer: no owner, so that it says the service is not open yet. */
const UNKNOWN: LegalNotice = { owner: null, versions: LEGAL_VERSIONS }

/** Who answers for the service and the versions in force, asked of the API on the server at every request. */
export async function readLegalNotice(): Promise<LegalNotice> {
  try {
    const api = createApiClient({ baseUrl: readWebEnvironment().API_URL, cache: 'no-store' })
    const { data } = await api.GET('/legal')
    return data ?? UNKNOWN
  } catch {
    return UNKNOWN
  }
}

/**
 * Whether the signed-in user accepted the versions in force, asked with the visitor's cookie. An API that does not answer reads as
 * accepted, so that a failure never locks a person out of their cabinet. The acceptance is a record of consent that the pages ask for, not a permission: no route of the API checks it.
 */
export async function readLegalAcceptance(): Promise<LegalAcceptance | null> {
  try {
    const secret = (await cookies()).get(SESSION_COOKIE)?.value
    if (secret === undefined || secret === '') return null
    const api = createApiClient({
      baseUrl: readWebEnvironment().API_URL,
      headers: { cookie: `${SESSION_COOKIE}=${secret}` },
      cache: 'no-store'
    })
    const { data } = await api.GET('/account/legal')
    return data ?? null
  } catch {
    return null
  }
}
