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

export const setupMarkSchema = z.strictObject({ step: z.enum(SETUP_STEP) })
export type SetupMark = z.infer<typeof setupMarkSchema>

/** The answer of a kept mark. */
export const setupMarkedSchema = z.object({ marked: z.literal(true) })
export type SetupMarked = z.infer<typeof setupMarkedSchema>
