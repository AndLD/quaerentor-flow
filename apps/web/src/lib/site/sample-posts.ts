import type { Locale } from '@/i18n/locales'
import { contentOf, type LanguageOfOlderContent, olderLanguageOf } from './language-content'
import samples from './sample-posts.json'
import type { EXAMPLE_SUBJECTS } from './pages'

export type ExampleSubject = (typeof EXAMPLE_SUBJECTS)[number]

/** A post of a run that the landing page shows, as the service's post is sent to Telegram: its date and its text in Telegram's HTML. */
export interface SamplePost {
  /** The day of the run, `YYYY-MM-DD`. */
  readonly madeAt: string
  readonly body: string
}

/**
 * The sample posts of the landing page's examples, in Ukrainian, English and Russian (French, German and Polish keep theirs in `language-content`): the content of `sample-posts.json`, made anew by the operator command
 * `landing-sample` ([the guide](../../../../../docs/operations/service-deployment.md#8-the-samples-of-the-landing-page)).
 */
export const SAMPLE_POSTS: Readonly<Record<ExampleSubject, Readonly<Record<LanguageOfOlderContent, SamplePost>>>> =
  samples

/** The sample of an example in a language: its own (French, German and Polish keep theirs in `language-content`), else English. */
export const samplePostOf = (subject: ExampleSubject, locale: Locale): SamplePost =>
  contentOf(locale)?.samples[subject] ?? SAMPLE_POSTS[subject][olderLanguageOf(locale)]
