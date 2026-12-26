import {
  type LegalAcceptance,
  type LegalDocument,
  type LegalNotice,
  LEGAL_VERSIONS,
  SESSION_COOKIE,
  textInLanguage
} from '@quaerentor/contracts'
import { cookies } from 'next/headers'
import { readWebEnvironment } from '@/environment'
import type { Locale } from '@/i18n/locales'
import { createApiClient } from '@/lib/api/client'
import { firstLegalView, type LegalView } from './legal-content'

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

/**
 * The version in force of a legal page in a language, asked of the API at every request: the text an admin published, or the first
 * version's content file while none was. An API that does not answer shows the first version.
 */
export async function readLegalPage(document: LegalDocument, locale: Locale): Promise<LegalView> {
  try {
    const api = createApiClient({ baseUrl: readWebEnvironment().API_URL, cache: 'no-store' })
    const { data } = await api.GET('/legal/{document}', { params: { path: { document } } })
    if (data?.texts)
      return {
        text: textInLanguage(data.texts, locale) ?? data.texts.uk,
        version: data.version,
        effectiveAt: data.effectiveAt
      }
  } catch {
    // The first version stands in
  }
  return firstLegalView(document, locale)
}
