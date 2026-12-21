import { AREA_PATH, KEYS_PATH, WELCOME_PATH } from '@/lib/session/areas'

/**
 * The steps to real work, in their order, after the first post (task 21.5), until the guide of 21.6 takes them over. The template of a post
 * belongs to a channel, so the channel comes before it. No step offers a fixed item: the Free plan allows none.
 */
export const ONBOARDING_STEPS = ['keys', 'channel', 'post', 'ready'] as const

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]

/** The step to real work that a page's query names, or nothing: the page is then the first setup, the bot and its test run. */
export const onboardingStepOf = (value: unknown): OnboardingStep | undefined =>
  ONBOARDING_STEPS.find((step) => step === value)

/** The address of a step, for the bot that the onboarding sets up once there is one. */
export const onboardingPath = (step: OnboardingStep, botId?: string): string =>
  `${WELCOME_PATH}?step=${step}${botId === undefined ? '' : `&bot=${botId}`}`

/** The topics a new user may start from; their texts are the messages `Guide.examples.<id>`. */
export const TOPIC_EXAMPLES = ['technology', 'space', 'energy', 'cars'] as const

/** The stops of the tour of the cabinet, in their order: the first one greets where the user is, the rest are pages. */
export const TOUR_STOPS = [
  { id: 'start', path: null },
  { id: 'home', path: AREA_PATH.Cabinet },
  { id: 'bots', path: `${AREA_PATH.Cabinet}/bots` },
  { id: 'keys', path: KEYS_PATH },
  { id: 'settings', path: `${AREA_PATH.Cabinet}/settings` }
] as const
