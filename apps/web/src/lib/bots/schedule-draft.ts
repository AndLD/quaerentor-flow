import { type BotConfiguration, botConfigurationSchema, type ReviewAtEnd } from '@quaerentor/contracts'

// What the editor of the schedule and the retention holds while its user types, and how it maps to the bot's configuration and back.

export interface ScheduleDraft {
  readonly times: readonly string[]
  readonly timeZone: string
  readonly deletes: boolean
  readonly days: string
  /** The longest time window of a run, in hours. */
  readonly lookBackHours: string
  /** Whether each post waits for its user to publish it (task 24.2). */
  readonly review: boolean
  /** How long a post waits, in hours (task 24.4); with no expiry, after how many it reminds. */
  readonly reviewHours: string
  /** Whether a post waits with no expiry at all. */
  readonly reviewNoExpiry: boolean
  /** What happens to a post at the end of its wait. */
  readonly reviewAtEnd: ReviewAtEnd
  /** Whether the items of a dropped post are freed. */
  readonly reviewFreesItems: boolean
}

/** What can be wrong with the schedule and the retention; the page has a text for each. */
export const SCHEDULE_PROBLEM = {
  Time: 'time',
  NoTime: 'noTime',
  Repeated: 'repeated',
  Close: 'close',
  Days: 'days',
  DaysLimit: 'daysLimit',
  LookBack: 'lookBack',
  ReviewHours: 'reviewHours',
  /** The choices of the wait that do not fit together; the page does not offer them, so this is a net for a draft made another way. */
  ReviewRules: 'reviewRules'
} as const
export type ScheduleProblemKind = (typeof SCHEDULE_PROBLEM)[keyof typeof SCHEDULE_PROBLEM]

/** The problems by the field: `time-<index>`, `times`, `days` and `lookBackHours`. */
export type ScheduleProblems = Readonly<Record<string, ScheduleProblemKind>>

/** What the editor shows of a bot's configuration. */
export function scheduleDraftOf({
  schedule,
  timeZone,
  retention,
  lookBackHours,
  reviewBeforePublishing,
  reviewRules
}: BotConfiguration): ScheduleDraft {
  return {
    times: schedule.times,
    timeZone,
    deletes: retention.enabled,
    days: String(retention.days),
    lookBackHours: String(lookBackHours),
    review: reviewBeforePublishing,
    reviewHours: String(reviewRules.waitHours),
    reviewNoExpiry: reviewRules.noExpiry,
    reviewAtEnd: reviewRules.atEnd,
    reviewFreesItems: reviewRules.freeItems
  }
}

/** The configuration with the schedule, the time window and the retention of the editor; what the editor does not show stays as it is. */
export function withSchedule(configuration: BotConfiguration, draft: ScheduleDraft): BotConfiguration {
  return {
    ...configuration,
    timeZone: draft.timeZone,
    lookBackHours: Number(draft.lookBackHours),
    reviewBeforePublishing: draft.review,
    reviewRules: {
      waitHours: Number(draft.reviewHours),
      noExpiry: draft.reviewNoExpiry,
      atEnd: draft.reviewAtEnd,
      freeItems: draft.reviewFreesItems
    },
    schedule: { times: [...draft.times].sort() },
    // A period that is off is not shown: the saved one stays for the day it is on again
    retention: draft.deletes
      ? { enabled: true, days: Number(draft.days) }
      : { ...configuration.retention, enabled: false }
  }
}

const TIME_LENGTH = 'HH:MM'.length

/** What the contract refuses of the schedule and the retention, by the field of the editor it is about. */
export function scheduleProblemsOf(draft: ScheduleDraft, configuration: BotConfiguration): ScheduleProblems {
  const times = draft.times.flatMap((time, index): [string, ScheduleProblemKind][] => {
    if (time.length !== TIME_LENGTH) return [[`time-${String(index)}`, SCHEDULE_PROBLEM.Time]]
    return draft.times.indexOf(time) === index ? [] : [[`time-${String(index)}`, SCHEDULE_PROBLEM.Repeated]]
  })
  const parsed = botConfigurationSchema.safeParse(configuration)
  const others = (parsed.success ? [] : parsed.error.issues).flatMap(
    ({ path: [area, field, index] }): [string, ScheduleProblemKind][] => {
      if (area === 'retention') return [['days', SCHEDULE_PROBLEM.Days]]
      if (area === 'lookBackHours') return [['lookBackHours', SCHEDULE_PROBLEM.LookBack]]
      if (area === 'reviewRules')
        return [
          field === 'waitHours'
            ? ['reviewHours', SCHEDULE_PROBLEM.ReviewHours]
            : ['reviewRules', SCHEDULE_PROBLEM.ReviewRules]
        ]
      if (area !== 'schedule' || field !== 'times' || index !== undefined) return []
      return [['times', draft.times.length === 0 ? SCHEDULE_PROBLEM.NoTime : SCHEDULE_PROBLEM.Close]]
    }
  )
  return Object.fromEntries([...times, ...others])
}
