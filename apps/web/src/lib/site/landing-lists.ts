import { sitePhotoPathOf, type SiteWords } from '@quaerentor/contracts'
import type { Locale } from '@/i18n/locales'
import { inLanguage } from './in-language'
import { TESTIMONIALS, type Testimonial } from './testimonials'

/** A question and its answer, in the language of the page. */
export interface QuestionText {
  readonly question: string
  readonly answer: string
}

/**
 * The questions and the testimonials of the landing page, from what an admin set (task 14.10): the questions in the page's language, none while
 * the shipped ones show; the testimonials of the stored list, or those of the content file while no list is set. A stored list may be empty, and
 * then the section is not on the page.
 */
export function landingListsOf(
  { questions, testimonials }: Pick<SiteWords, 'questions' | 'testimonials'>,
  locale: Locale
): { questions: QuestionText[] | null; testimonials: readonly Testimonial[] } {
  return {
    questions:
      questions?.map(({ question, answer }) => ({
        question: inLanguage(question, locale),
        answer: inLanguage(answer, locale)
      })) ?? null,
    testimonials:
      testimonials?.map(({ name, text, photo }) => ({
        name,
        text,
        ...(photo !== null && { photo: sitePhotoPathOf(photo) })
      })) ?? TESTIMONIALS
  }
}
