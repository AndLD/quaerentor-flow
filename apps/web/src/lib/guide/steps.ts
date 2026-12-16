import { AREA_PATH, KEYS_PATH, WELCOME_PATH } from '@/lib/session/areas'

/**
 * The steps of the onboarding, in their order (task 12.10). The template of a post belongs to a channel, so the channel comes before it.
 * No step offers a fixed item: the Free plan allows none.
 */
export const ONBOARDING_STEPS = ['keys', 'bot', 'channel', 'post', 'ready'] as const

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]

/** The step a page's query names, or the first one. */
export const onboardingStepOf = (value: unknown): OnboardingStep =>
  ONBOARDING_STEPS.find((step) => step === value) ?? ONBOARDING_STEPS[0]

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
