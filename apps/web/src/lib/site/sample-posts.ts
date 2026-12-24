import type { Locale } from '@/i18n/locales'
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
 * The sample posts of the landing page's examples, in each language of the website: the content of `sample-posts.json`, made anew by the operator command
 * `landing-sample` ([the guide](../../../../../docs/operations/service-deployment.md#8-the-samples-of-the-landing-page)).
 */
export const SAMPLE_POSTS: Readonly<Record<ExampleSubject, Readonly<Record<Locale, SamplePost>>>> = samples
