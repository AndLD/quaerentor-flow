import { z } from 'zod'

/**
 * The steps of a user's first setup (task 21.5) and of the second guide (21.6), which the admins' figures count (21.7): each is kept once a user, with its time and
 * nothing else.
 */
export const SETUP_STEP = {
  Opened: 'opened',
  SentenceWritten: 'sentence-written',
  SettingsAccepted: 'settings-accepted',
  TestStarted: 'test-started',
  PostSeen: 'post-seen',
  SentToTelegram: 'sent-to-telegram',
  ChangedAndRetried: 'changed-and-retried',
  RealWorkChosen: 'real-work-chosen',
  // The second guide (task 21.6): each is marked when the service has checked the step
  GuideKey: 'guide-key',
  GuideTelegramBot: 'guide-telegram-bot',
  GuideChannel: 'guide-channel',
  GuideDigest: 'guide-digest',
  GuidePost: 'guide-post',
  GuideSwitchedOn: 'guide-switched-on'
} as const
export type SetupStep = (typeof SETUP_STEP)[keyof typeof SETUP_STEP]

/**
 * The ways of the second guide (task 21.6), as the reminders of 21.12 need them, for the server that cannot read the web's list of steps: for each
 * goal, its steps in order, each with the id of the page's `?step=` and the mark it leaves. A test of the web holds that this is what `GUIDE_STEPS` says.
 */
export const GUIDE_WAYS = {
  digest: [
    { step: 'key', mark: SETUP_STEP.GuideKey },
    { step: 'digest', mark: SETUP_STEP.GuideDigest },
    { step: 'schedule', mark: SETUP_STEP.GuideSwitchedOn }
  ],
  channel: [
    { step: 'key', mark: SETUP_STEP.GuideKey },
    { step: 'telegram-bot', mark: SETUP_STEP.GuideTelegramBot },
    { step: 'channel', mark: SETUP_STEP.GuideChannel },
    { step: 'post', mark: SETUP_STEP.GuidePost },
    { step: 'schedule', mark: SETUP_STEP.GuideSwitchedOn }
  ]
} as const

export const setupMarkSchema = z.strictObject({ step: z.enum(SETUP_STEP) })
export type SetupMark = z.infer<typeof setupMarkSchema>

/** The answer of a kept mark. */
export const setupMarkedSchema = z.object({ marked: z.literal(true) })
export type SetupMarked = z.infer<typeof setupMarkedSchema>
