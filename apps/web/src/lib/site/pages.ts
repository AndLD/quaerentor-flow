/** The public pages of the site that other pages link to; the pages themselves are built by the tasks of phase 14. */
export const SITE_PATH = {
  SignUp: '/sign-up',
  /** The documentation (task 14.4); its pages are `/docs/<page>`. */
  Docs: '/docs',
  /** The page of the social project (task 14.2). */
  SocialProject: '/social-project',
  /** The terms of use and the privacy policy (task 14.5), which every page links to. */
  Terms: '/terms',
  Privacy: '/privacy',
  /** Where a signed-in user accepts a new version of them. */
  AcceptTerms: '/accept-terms'
} as const

/** The three steps of how the service works, in order; each has a title and a text in the messages. */
export const HOW_STEPS = ['describe', 'search', 'publish'] as const

/** The subjects the examples name: news and not only news. */
export const EXAMPLE_SUBJECTS = ['news', 'prices', 'tickets'] as const

export const FEATURES = ['topics', 'sources', 'schedule', 'channels', 'review', 'keys'] as const

/** The plans the landing page names, without their numbers and prices, which the plans page holds. */
export const LANDING_PLANS = ['free', 'plus', 'pro', 'custom'] as const

export const QUESTIONS = ['what', 'cost', 'keys', 'channels', 'control'] as const
