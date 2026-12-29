import { siteWordsSchema, SITE_TEXT_SCOPE, type SiteWords } from '@quaerentor/contracts'
import { cache } from 'react'
import { readWebEnvironment } from '@/environment'
import { createServerApi } from '@/lib/api/server-client'

/** The tag of the cached words of the landing page: a save in the admin area ends it (`refreshSiteWords`). */
export const SITE_WORDS_TAG = 'site-words'

/** How long the landing page's words are kept without a save in the admin area ending them: a save of another instance, or a store that was changed by hand. */
const KEPT_SECONDS = 60

/** How long the API has to answer, so that a page that waits for it is never slower than that. */
const ANSWER_MS = 2000

/** No words set: every text, the questions and the testimonials are the shipped ones. */
export const NO_WORDS: SiteWords = {
  texts: {},
  questions: null,
  testimonials: null,
  samplesHidden: [],
  introVideos: [],
  introPlaces: []
}

/**
 * The words of the landing page that an admin set (task 14.10), kept by the server for a minute and ended at once by a save in the admin area.
 * They are the same for every visitor, so no cookie goes with the request. An API that does not answer, or answers what is not words, is no words:
 * the shipped texts show.
 */
export const readLandingWords = cache(async (): Promise<SiteWords> => {
  try {
    const response = await fetch(`${readWebEnvironment().API_URL}/site/texts/${SITE_TEXT_SCOPE.Landing}`, {
      next: { revalidate: KEPT_SECONDS, tags: [SITE_WORDS_TAG] },
      signal: AbortSignal.timeout(ANSWER_MS)
    })
    if (!response.ok) return NO_WORDS
    const words = siteWordsSchema.safeParse(await response.json())
    return words.success ? words.data : NO_WORDS
  } catch {
    return NO_WORDS
  }
})

/**
 * The words of the social project's page, asked of the API with the visitor's cookie at every request and never kept: the API tells them to
 * those who may open that page only (task 14.14), so what hides the page hides them. No answer is no words.
 */
export const readSocialProjectWords = cache(async (): Promise<SiteWords> => {
  try {
    const api = await createServerApi()
    const { data } = await api.GET('/site/texts/{scope}', {
      params: { path: { scope: SITE_TEXT_SCOPE.SocialProject } }
    })
    return data ?? NO_WORDS
  } catch {
    return NO_WORDS
  }
})
