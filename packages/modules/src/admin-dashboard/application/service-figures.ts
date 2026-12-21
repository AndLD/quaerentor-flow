import { type FunnelWeek, SETUP_STEP, type SetupStep, type TestDay } from '@quaerentor/contracts'
import { RUN_STATE, SKIP_REASON } from '@quaerentor/kernel'

const DAY_MS = 86_400_000
const MINUTE_MS = 60_000

/** The day (UTC) of a time. */
export const dayOf = (at: Date): string => at.toISOString().slice(0, 10)

/** The days from `from` to `to`, both included, oldest first. */
export function daysBetween(from: Date, to: Date): string[] {
  const days: string[] = []
  for (let time = Date.parse(dayOf(from)); time <= to.getTime(); time += DAY_MS) days.push(dayOf(new Date(time)))
  return days
}

/** The Monday (UTC) of the week of a time. */
export function weekOf(at: Date): string {
  const day = Date.parse(dayOf(at))
  return dayOf(new Date(day - ((new Date(day).getUTCDay() + 6) % 7) * DAY_MS))
}

/** A user as the funnel counts them: when they signed up, and each step of the first setup they reached. */
export interface FunnelUser {
  readonly createdAt: Date
  readonly marks: readonly { readonly step: string; readonly at: Date }[]
}

const STEPS: readonly SetupStep[] = Object.values(SETUP_STEP)

const median = (values: readonly number[]): number | null => {
  if (values.length === 0) return null
  const sorted = [...values].sort((first, second) => first - second)
  const middle = Math.floor(sorted.length / 2)
  const upper = sorted[middle] ?? 0
  return Math.round(sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? upper) + upper) / 2)
}

/** The furthest step a user reached, in the order of the steps; none for a user who reached none. */
const furthestOf = ({ marks }: FunnelUser): SetupStep | undefined =>
  [...STEPS].reverse().find((step) => marks.some((mark) => mark.step === step))

/** The way of the users step by step, by the week of their sign-up, the newest week first. */
export function funnelOf(users: readonly FunnelUser[]): FunnelWeek[] {
  const weeks = new Map<string, FunnelUser[]>()
  for (const user of users) {
    const week = weekOf(user.createdAt)
    weeks.set(week, [...(weeks.get(week) ?? []), user])
  }
  return [...weeks]
    .sort(([first], [second]) => second.localeCompare(first))
    .map(([week, signedUp]) => ({
      week,
      signedUp: signedUp.length,
      steps: STEPS.map((step) => {
        const minutes = signedUp.flatMap(({ createdAt, marks }) =>
          marks
            .filter((mark) => mark.step === step)
            .map(({ at }) => Math.max(at.getTime() - createdAt.getTime(), 0) / MINUTE_MS)
        )
        const stopped = signedUp.filter((user) => furthestOf(user) === step).length
        return { step, reached: minutes.length, stopped, medianMinutes: median(minutes) }
      })
    }))
}

/** A test run as the figures count it. */
export interface TestRunOfDay {
  readonly createdAt: Date
  readonly state: string
  readonly skipReason: string | null
}

const REFUSALS: readonly string[] = [SKIP_REASON.TopicRefused, SKIP_REASON.ProviderBlocked]

/** The test runs of each day of `days`: all of them, the empty ones, those refused for their topics and those that failed. */
export function testDaysOf(days: readonly string[], runs: readonly TestRunOfDay[]): TestDay[] {
  return days.map((day) => {
    const of = runs.filter((run) => dayOf(run.createdAt) === day)
    return {
      day,
      runs: of.length,
      empty: of.filter(({ state }) => state === RUN_STATE.Rejected).length,
      refused: of.filter(({ skipReason }) => skipReason !== null && REFUSALS.includes(skipReason)).length,
      failed: of.filter(({ state }) => state === RUN_STATE.Failed).length
    }
  })
}

/**
 * The day a key's cap would end at the pace of the last week, where that comes before its period ends: a month's cap on a later day of the
 * month, a day's cap today when a day's use passes it.
 */
export function endOfCap(
  { left, cap, period }: { readonly left: number; readonly cap: number; readonly period: string },
  lastWeek: readonly number[],
  now: Date
): string | null {
  const pace = lastWeek.reduce((sum, requests) => sum + requests, 0) / 7
  if (left <= 0) return dayOf(now)
  if (pace <= 0) return null
  // A period of a day is written as a day, one of a month as a month
  if (period.length === 10) return pace >= cap ? dayOf(now) : null
  const ends = dayOf(new Date(Date.parse(dayOf(now)) + Math.ceil(left / pace) * DAY_MS))
  return ends.slice(0, 7) === period ? ends : null
}
