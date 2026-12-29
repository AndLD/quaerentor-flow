import type { LandingSample } from '@quaerentor/contracts'
import { DOC_PAGES } from './doc-pages'

/** The public pages of the site that other pages link to; the pages themselves are built by the tasks of phase 14. */
export const SITE_PATH = {
  SignIn: '/sign-in',
  SignUp: '/sign-up',
  /** The documentation (task 14.4); its pages are `/docs/<page>`. */
  Docs: '/docs',
  /** The terms of use and the privacy policy (task 14.5), which every page links to. */
  Terms: '/terms',
  Privacy: '/privacy',
  /** The cookie notice (task 14.11). */
  Cookies: '/cookies',
  /** The plans with their limits and the checkout that takes no payment yet (task 14.7). */
  Plans: '/plans',
  Checkout: '/checkout',
  /** Where a signed-in user accepts a new version of them. */
  AcceptTerms: '/accept-terms'
} as const

/** The sections of the landing page that the header's menu leads to, as the addresses that open the page at them (I-226). */
export const LANDING_ANCHOR = { How: '/#how', Examples: '/#examples' } as const

/** The three steps of how the service works, in order; each has a title and a text in the messages. */
export const HOW_STEPS = ['describe', 'search', 'publish'] as const

/** The subjects the examples name: news and not only news. */
export const EXAMPLE_SUBJECTS = ['news', 'prices', 'tickets'] as const

/**
 * Whether the landing page has its examples section: real bots that an admin marked, or at least one sample that is not hidden (task 25.8).
 * The page shows the section by it, and the header's menu leads to it only while it does (I-226).
 */
export const hasExamples = (marked: number, samplesHidden: readonly LandingSample[]): boolean =>
  marked > 0 || EXAMPLE_SUBJECTS.some((subject) => !samplesHidden.includes(subject))

export const FEATURES = ['topics', 'sources', 'schedule', 'channels', 'review', 'keys'] as const

/** The plans the landing page names, without their numbers and prices, which the plans page holds. */
export const LANDING_PLANS = ['free', 'plus', 'pro', 'custom'] as const

export const QUESTIONS = ['what', 'cost', 'keys', 'channels', 'control'] as const

/** The paid plans of the landing page: the ones the checkout names; the free plan needs none. */
export const CHECKOUT_PLANS = ['plus', 'pro'] as const

/** The limits the plans page shows for a plan, in order; each is a field of the limits the API gives (the data requests' tests are not a plan's offer). */
export const PLAN_LIMIT_ROWS = ['bots', 'topicsPerBot', 'runsPer24Hours', 'fixedItemsPerBot', 'retentionDays'] as const

/**
 * The pages of the sitemap (task 14.13), without their language and each in every language: the public pages that a person may find in a search.
 * A task that builds a public page adds its path here (the plans page 14.7, the social project 14.2); the documentation's pages enter from `DOC_PAGES`; the pages of the
 * accounts and of the two areas are never listed, and `robots.txt` keeps the engines out of them.
 */
export const SITEMAP_PATHS = [
  '',
  SITE_PATH.Plans,
  SITE_PATH.Terms,
  SITE_PATH.Privacy,
  SITE_PATH.Cookies,
  SITE_PATH.Docs,
  ...DOC_PAGES.map((page) => `${SITE_PATH.Docs}/${page}`)
] as const

/** The pages that need a person or answer one, without their language, which `robots.txt` keeps the search engines out of. */
export const PRIVATE_PATHS = [
  '/app',
  '/admin',
  SITE_PATH.SignUp,
  '/sign-in',
  '/confirm-email',
  '/reset-password',
  SITE_PATH.AcceptTerms,
  '/waiting',
  '/deletion',
  '/unsubscribe',
  // The page of an invitation link, whose code is a secret (task 27.5)
  '/invite'
] as const
