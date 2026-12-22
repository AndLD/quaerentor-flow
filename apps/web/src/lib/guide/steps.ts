import { SETUP_STEP, type SetupStep } from '@quaerentor/contracts'
import { AREA_PATH, KEYS_PATH, WELCOME_PATH } from '@/lib/session/areas'

/** Where the posts of a bot go: the user's private chat (the personal digest, task 21.13), or a channel of their own. */
export const GUIDE_GOAL = { Digest: 'digest', Channel: 'channel' } as const
export type GuideGoal = (typeof GUIDE_GOAL)[keyof typeof GUIDE_GOAL]

/** The question that opens the guide: it is no step, and nothing is checked in it. */
export const WHERE_STEP = 'where'

/** What the service has checked of a user and the bot a guide works on: each step is done by these facts and by nothing a user says. */
export interface GuideFacts {
  /** The user saved a key of Gemini, which the service checked when it was saved. */
  readonly geminiKey: boolean
  /** The user has a Telegram bot of their own, or a channel that holds the token of one. */
  readonly telegramBot: boolean
  /** A channel of the bot holds a token that the service checked against the channel and its rights. */
  readonly channel: boolean
  /** The bot has the digest to the user's private chat, which is not off. */
  readonly digest: boolean
  /** A post of the bot has gone out to a channel: a run published it, or a test post was sent. */
  readonly postSent: boolean
  /** The bot is active and a scheduled run is next. */
  readonly switchedOn: boolean
}

/**
 * A step of the guide: its id (also the message `Guide.real.<id>` and the page's `?step=`), the goals it belongs to, what the service must have
 * checked for it to be done, and the step of the admins' figures it marks. A step is added here and nowhere else.
 */
export interface GuideStep {
  readonly id: string
  readonly goals: readonly GuideGoal[]
  readonly done: (facts: GuideFacts) => boolean
  readonly marks?: SetupStep
  /** The very page of the other service that the step is done in. */
  readonly link?: string
  /** The reasons why its check usually fails: the messages `Guide.real.<id>.reasons.<reason>`. */
  readonly reasons: readonly string[]
}

const BOTH = [GUIDE_GOAL.Digest, GUIDE_GOAL.Channel] as const

/** The steps to real work, in their order. The schedule is the last: the bot is switched on, with the time of its first run. */
export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    id: 'key',
    goals: BOTH,
    done: (facts) => facts.geminiKey,
    marks: SETUP_STEP.GuideKey,
    link: 'https://aistudio.google.com/apikey',
    reasons: ['copied', 'quota', 'restricted']
  },
  {
    id: 'digest',
    goals: [GUIDE_GOAL.Digest],
    done: (facts) => facts.digest,
    marks: SETUP_STEP.GuideDigest,
    reasons: ['notJoined', 'stopped']
  },
  {
    id: 'telegram-bot',
    goals: [GUIDE_GOAL.Channel],
    done: (facts) => facts.telegramBot,
    marks: SETUP_STEP.GuideTelegramBot,
    link: 'https://t.me/BotFather',
    reasons: ['limit', 'oldApp', 'token']
  },
  {
    id: 'channel',
    goals: [GUIDE_GOAL.Channel],
    done: (facts) => facts.channel,
    marks: SETUP_STEP.GuideChannel,
    link: 'https://web.telegram.org',
    reasons: ['rights', 'admin', 'taken']
  },
  {
    id: 'post',
    goals: [GUIDE_GOAL.Channel],
    done: (facts) => facts.postSent,
    marks: SETUP_STEP.GuidePost,
    reasons: ['key', 'busy', 'refused']
  },
  {
    id: 'schedule',
    goals: BOTH,
    done: (facts) => facts.switchedOn,
    marks: SETUP_STEP.GuideSwitchedOn,
    reasons: ['paused', 'noneLive']
  }
]

/** The steps of a goal, in order. */
export const stepsOf = (goal: GuideGoal, steps: readonly GuideStep[] = GUIDE_STEPS): GuideStep[] =>
  steps.filter(({ goals }) => goals.includes(goal))

/** The steps of a goal that the service has not checked yet. */
export const stepsLeft = (goal: GuideGoal, facts: GuideFacts, steps: readonly GuideStep[] = GUIDE_STEPS): GuideStep[] =>
  stepsOf(goal, steps).filter(({ done }) => !done(facts))

/** The goal a page's query names, or nothing. */
export const goalOf = (value: unknown): GuideGoal | undefined =>
  Object.values(GUIDE_GOAL).find((goal) => goal === value)

/** The goal of a bot that has one of its destinations already: a channel of its own wins over the digest; none where it has neither. */
export function goalOfFacts(facts: Pick<GuideFacts, 'channel' | 'digest'>): GuideGoal | undefined {
  if (facts.channel) return GUIDE_GOAL.Channel
  return facts.digest ? GUIDE_GOAL.Digest : undefined
}

/** The step of the guide that a page's query names (the question included), or nothing: the page is then the first setup. */
export const guideStepOf = (value: unknown, steps: readonly GuideStep[] = GUIDE_STEPS): string | undefined =>
  value === WHERE_STEP ? WHERE_STEP : steps.find(({ id }) => id === value)?.id

/** The address of a step of the guide, for the bot it works on and the goal chosen. */
export const guidePath = (step: string, botId?: string, goal?: GuideGoal): string =>
  `${WELCOME_PATH}?step=${step}${goal === undefined ? '' : `&goal=${goal}`}${botId === undefined ? '' : `&bot=${botId}`}`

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
