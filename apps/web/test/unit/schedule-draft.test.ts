import {
  type ScheduleDraft,
  scheduleDraftOf,
  type ScheduleProblems,
  scheduleProblemsOf,
  withSchedule
} from '../../src/lib/bots/schedule-draft'
import { richConfiguration as rich } from './bot-fixture'

const draft = scheduleDraftOf(rich)
const problemsOf = (part: Partial<ScheduleDraft>): ScheduleProblems => {
  const changed = { ...draft, ...part }
  return scheduleProblemsOf(changed, withSchedule(rich, changed))
}

describe('the schedule and the retention in the editor', () => {
  it('go back to the same configuration when nothing is changed', () => {
    expect(draft).toEqual({
      times: ['07:00', '16:00'],
      timeZone: 'Europe/Kyiv',
      deletes: true,
      days: '14',
      lookBackHours: String(rich.lookBackHours),
      review: false,
      reviewHours: '24',
      reviewNoExpiry: false,
      reviewAtEnd: 'drop',
      reviewFreesItems: false
    })
    expect(withSchedule(rich, draft)).toEqual(rich)
    expect(problemsOf({})).toEqual({})
  })

  it('save the times in their order, and keep the period of a retention that is off', () => {
    const changed = {
      times: ['16:00', '07:30'],
      timeZone: 'UTC',
      deletes: false,
      days: 'x',
      lookBackHours: '48',
      review: false,
      reviewHours: '12',
      reviewNoExpiry: false,
      reviewAtEnd: 'publish' as const,
      reviewFreesItems: false
    }
    const saved = withSchedule(rich, changed)

    expect(saved).toMatchObject({
      timeZone: 'UTC',
      schedule: { times: ['07:30', '16:00'] },
      lookBackHours: 48,
      retention: { enabled: false, days: 14 },
      reviewRules: { waitHours: 12, noExpiry: false, atEnd: 'publish', freeItems: false }
    })
  })

  it('name an empty, a repeated and a close time, none at all, and a wrong period', () => {
    expect(problemsOf({ times: ['07:00', ''] })).toEqual({ 'time-1': 'time' })
    expect(problemsOf({ times: ['07:00', '07:00'] })).toEqual({ 'time-1': 'repeated' })
    expect(problemsOf({ times: ['23:30', '00:30'] })).toEqual({ times: 'close' })
    expect(problemsOf({ times: [] })).toEqual({ times: 'noTime' })
    for (const days of ['', '0', '1.5', '400', 'x']) expect(problemsOf({ days })).toEqual({ days: 'days' })
    for (const hours of ['', '0', '1.5', '169', 'x'])
      expect(problemsOf({ lookBackHours: hours })).toEqual({ lookBackHours: 'lookBack' })
    expect(problemsOf({ lookBackHours: '168' })).toEqual({})
    expect(problemsOf({ timeZone: 'Nowhere' })).toEqual({})
  })

  it('name a wrong time of the wait and the choices of the wait that do not fit together', () => {
    for (const hours of ['', '0', '1.5', '169', 'x'])
      expect(problemsOf({ reviewHours: hours })).toEqual({ reviewHours: 'reviewHours' })
    expect(problemsOf({ reviewHours: '168' })).toEqual({})
    expect(problemsOf({ reviewNoExpiry: true, reviewAtEnd: 'publish' })).toEqual({ reviewRules: 'reviewRules' })
    expect(problemsOf({ reviewNoExpiry: true, reviewFreesItems: true })).toEqual({ reviewRules: 'reviewRules' })
    expect(problemsOf({ reviewAtEnd: 'publish', reviewFreesItems: true })).toEqual({ reviewRules: 'reviewRules' })
    expect(problemsOf({ reviewNoExpiry: true })).toEqual({})
  })
})
