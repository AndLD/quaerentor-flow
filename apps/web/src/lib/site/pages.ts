/** The public pages of the site that other pages link to; the pages themselves are built by the tasks of phase 14. */
export const SITE_PATH = {
  SignUp: '/sign-up',
  /** The documentation (task 14.4). */
  Docs: '/docs',
  /** The page of the social project (task 14.2). */
  SocialProject: '/social-project',
  /** The terms of use and the privacy policy (task 14.5), which every page links to. */
  Terms: '/terms',
  Privacy: '/privacy',
  /** The plans with their limits and the checkout that takes no payment yet (task 14.7). */
  Plans: '/plans',
  Checkout: '/checkout',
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

/** The paid plans of the landing page: the ones the checkout names; the free plan needs none. */
export const CHECKOUT_PLANS = ['plus', 'pro'] as const

/** The limits the plans page shows for a plan, in order; each is a field of the limits the API gives (the data requests' tests are not a plan's offer). */
export const PLAN_LIMIT_ROWS = ['bots', 'topicsPerBot', 'runsPer24Hours', 'fixedItemsPerBot', 'retentionDays'] as const
