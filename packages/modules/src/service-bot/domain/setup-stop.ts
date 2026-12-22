import { GUIDE_WAYS, SETUP_STEP, type SetupStep } from '@quaerentor/contracts'

/** The two stops a reminder is for, each once for a user (task 21.12): in the first setup, or on the way to real work. */
export const REMINDER_KIND = { Setup: 'setup', Guide: 'guide' } as const
export type ReminderKind = (typeof REMINDER_KIND)[keyof typeof REMINDER_KIND]

/** What is left to do where the user stopped: the reminder names it, in its words. */
export const LEFT = {
  /** The first setup: the bot is not made yet. */
  Write: 'write',
  /** The first setup: the bot is made, its test run is not started. */
  StartTest: 'start-test',
  /** The first setup: the test run is started, its post is not seen. */
  SeePost: 'see-post',
  /** The post is seen, and the user has not yet said what next. */
  Choose: 'choose',
  /** Real work is chosen, and where the posts go is not. */
  Where: 'where',
  /** A step of the guide, by its id in `?step=`. */
  Step: 'step'
} as const
export type Left = (typeof LEFT)[keyof typeof LEFT]

export interface Stop {
  readonly kind: ReminderKind
  readonly left: Left
  /** The id of the guide's step, when `left` is a step. */
  readonly step?: string
  /** The page of the cabinet that leads to the very step, without the language. */
  readonly path: string
}

const WELCOME = '/app/welcome'

const has = (marks: ReadonlySet<SetupStep>, ...steps: SetupStep[]): boolean => steps.some((step) => marks.has(step))

/** The ways whose own marks the user has: a mark of the digest says the way is the private chat, a mark of a channel's steps the way of a channel. */
function wayOf(marks: ReadonlySet<SetupStep>): 'digest' | 'channel' | undefined {
  if (has(marks, SETUP_STEP.GuideTelegramBot, SETUP_STEP.GuideChannel, SETUP_STEP.GuidePost)) return 'channel'
  return marks.has(SETUP_STEP.GuideDigest) ? 'digest' : undefined
}

/**
 * Where a user stopped, from the steps they reached, and what leads them on; nothing for a user who never began or who is done. No post seen is
 * a stop of the first setup; after it, a bot not yet switched on for real work is a stop of the guide.
 */
export function stopOf(marks: ReadonlySet<SetupStep>): Stop | null {
  if (marks.has(SETUP_STEP.GuideSwitchedOn)) return null
  if (!has(marks, SETUP_STEP.PostSeen, SETUP_STEP.RealWorkChosen)) {
    if (!marks.has(SETUP_STEP.Opened)) return null
    const left = marks.has(SETUP_STEP.TestStarted)
      ? LEFT.SeePost
      : has(marks, SETUP_STEP.SentenceWritten, SETUP_STEP.SettingsAccepted)
        ? LEFT.StartTest
        : LEFT.Write
    return { kind: REMINDER_KIND.Setup, left, path: WELCOME }
  }
  if (!marks.has(SETUP_STEP.RealWorkChosen)) return { kind: REMINDER_KIND.Guide, left: LEFT.Choose, path: WELCOME }
  const way = wayOf(marks)
  if (way === undefined) return { kind: REMINDER_KIND.Guide, left: LEFT.Where, path: `${WELCOME}?step=where` }
  const next = GUIDE_WAYS[way].find(({ mark }) => !marks.has(mark))
  if (next === undefined) return null
  return {
    kind: REMINDER_KIND.Guide,
    left: LEFT.Step,
    step: next.step,
    path: `${WELCOME}?step=${next.step}&goal=${way}`
  }
}

/** The hour of day, 0 to 23, where the time zone is. */
export function localHour(at: Date, timeZone: string): number {
  try {
    const hour = new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hourCycle: 'h23' })
      .formatToParts(at)
      .find(({ type }) => type === 'hour')?.value
    return Number(hour ?? at.getUTCHours())
  } catch {
    // A zone that the runtime does not know is read as UTC
    return at.getUTCHours()
  }
}

/** The night of a person, when the service's bot does not write: from 22 to 8 where they are. */
export const NIGHT = { from: 22, to: 8 } as const

export const isNight = (at: Date, timeZone: string): boolean => {
  const hour = localHour(at, timeZone)
  return hour >= NIGHT.from || hour < NIGHT.to
}
