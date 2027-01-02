import {
  type LegalAcceptance,
  type LegalDocument,
  type LegalNotice,
  type LegalTexts,
  LEGAL_VERSIONS,
  SESSION_COOKIE,
  SITE_LANGUAGES,
  textInLanguage
} from '@quaerentor/contracts'
import { cookies } from 'next/headers'
import { readWebEnvironment } from '@/environment'
import type { Locale } from '@/i18n/locales'
import { createApiClient } from '@/lib/api/client'
import { firstLegalView, type LegalView, ownLegalContent } from './legal-content'

/** What the page says when the API does not answer: no owner, so that it says the service is not open yet. */
const UNKNOWN: LegalNotice = { owner: null, support: null, versions: LEGAL_VERSIONS }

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
 * The address of support, the one place the pages read it from (task 18.8): the deployment's own, else the contact of the legal pages, none where
 * neither is set or the API does not answer.
 */
export async function readSupportAddress(): Promise<string | null> {
  return (await readLegalNotice()).support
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

/**
 * The texts of a page in force, each language's own: what the admin area's editor of a new version starts from (task 26.5). A language that has no
 * text of its own is left out, so that the editor starts it empty and a new version never stores one language's words as another's: the text that a
 * page shows for it is the fallback of the service, which is not its own.
 */
export async function readLegalTextsInForce(document: LegalDocument): Promise<LegalTexts> {
  try {
    const api = createApiClient({ baseUrl: readWebEnvironment().API_URL, cache: 'no-store' })
    const { data } = await api.GET('/legal/{document}', { params: { path: { document } } })
    if (data?.texts) return data.texts
  } catch {
    // The first version stands in
  }
  return firstLegalTexts(document)
}

/** The first version's texts, from the content files: those that each language has written. */
function firstLegalTexts(document: LegalDocument): LegalTexts {
  const own = (locale: Locale): LegalTexts['uk'] | undefined => {
    const content = ownLegalContent(document, locale)
    return content === undefined ? undefined : { title: content.title, lead: content.lead, sections: content.sections }
  }
  // Ukrainian and English are always written, so the object holds the two that the type asks for
  return Object.fromEntries(
    SITE_LANGUAGES.flatMap((locale) => {
      const text = own(locale)
      return text === undefined ? [] : [[locale, text] as const]
    })
  ) as LegalTexts
}
