import { SETUP_STEP } from '@quaerentor/contracts'
import { RUN_STATE, SKIP_REASON } from '@quaerentor/kernel'
import {
  daysBetween,
  endOfCap,
  funnelOf,
  type FunnelUser,
  testDaysOf,
  type TestRunOfDay,
  weekOf
} from '../../src/admin-dashboard/application/service-figures.js'

const at = (iso: string): Date => new Date(iso)

describe('the figures of the service’s resources', () => {
  it('counts a week from its Monday, and every day between two times', () => {
    expect(weekOf(at('2026-12-21T00:00:00Z'))).toBe('2026-12-21')
    expect(weekOf(at('2026-12-27T23:59:00Z'))).toBe('2026-12-21')
    expect(daysBetween(at('2026-12-30T23:00:00Z'), at('2027-01-01T00:00:00Z'))).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01'
    ])
  })

  it('tells how many of a week reached each step, how many stopped there and how long it took, the newest week first', () => {
    const signedUp = at('2026-12-14T10:00:00Z')
    const mark = (step: string, minutes: number): { step: string; at: Date } => ({
      step,
      at: new Date(signedUp.getTime() + minutes * 60_000)
    })
    const [newer, week] = funnelOf([
      { createdAt: signedUp, marks: [mark(SETUP_STEP.Opened, 1), mark(SETUP_STEP.PostSeen, 10)] },
      { createdAt: signedUp, marks: [mark(SETUP_STEP.Opened, 3)] },
      { createdAt: signedUp, marks: [mark(SETUP_STEP.Opened, 8)] },
      { createdAt: signedUp, marks: [] },
      // A mark from before the account is no negative time
      { createdAt: at('2026-12-22T10:00:00Z'), marks: [{ step: SETUP_STEP.Opened, at: at('2026-12-22T09:00:00Z') }] }
    ])

    expect(newer).toMatchObject({ week: '2026-12-21', signedUp: 1 })
    expect(newer?.steps[0]).toEqual({ step: 'opened', reached: 1, stopped: 1, medianMinutes: 0 })
    expect(week).toMatchObject({ week: '2026-12-14', signedUp: 4 })
    expect(week?.steps.find(({ step }) => step === 'opened')).toEqual({
      step: 'opened',
      reached: 3,
      stopped: 2,
      medianMinutes: 3
    })
    expect(week?.steps.find(({ step }) => step === 'post-seen')).toEqual({
      step: 'post-seen',
      reached: 1,
      stopped: 1,
      medianMinutes: 10
    })
    expect(week?.steps.find(({ step }) => step === 'real-work-chosen')).toMatchObject({
      reached: 0,
      medianMinutes: null
    })
  })

  it('takes the middle of an even number of times', () => {
    const createdAt = at('2026-12-14T10:00:00Z')
    const user = (minutes: number): FunnelUser => ({
      createdAt,
      marks: [{ step: SETUP_STEP.Opened, at: new Date(createdAt.getTime() + minutes * 60_000) }]
    })

    expect(funnelOf([user(2), user(5)])[0]?.steps[0]?.medianMinutes).toBe(4)
  })

  it('counts the empty, the refused and the failed test runs of each day', () => {
    const createdAt = at('2026-12-20T12:00:00Z')
    const run = (state: string, skipReason: string | null = null): TestRunOfDay => ({ createdAt, state, skipReason })
    expect(
      testDaysOf(
        ['2026-12-19', '2026-12-20'],
        [
          run(RUN_STATE.Previewed),
          run(RUN_STATE.Rejected),
          run(RUN_STATE.Failed),
          run(RUN_STATE.Skipped, SKIP_REASON.TopicRefused),
          run(RUN_STATE.Skipped, SKIP_REASON.ProviderBlocked),
          run(RUN_STATE.Skipped, SKIP_REASON.Running)
        ]
      )
    ).toEqual([
      { day: '2026-12-19', runs: 0, empty: 0, refused: 0, failed: 0 },
      { day: '2026-12-20', runs: 6, empty: 1, refused: 2, failed: 1 }
    ])
  })

  it.each([
    ['a month’s key with nothing left', { left: 0, cap: 100, period: '2026-12' }, [0], '2026-12-21'],
    ['a key that was not asked', { left: 50, cap: 100, period: '2026-12' }, [0, 0], null],
    ['a month’s key that ends within the month', { left: 5, cap: 100, period: '2026-12' }, [7, 7], '2026-12-24'],
    ['a month’s key that lasts the month', { left: 500, cap: 1000, period: '2026-12' }, [7], null],
    ['a day’s key that a day’s use passes', { left: 10, cap: 20, period: '2026-12-21' }, [70, 70], '2026-12-21'],
    ['a day’s key with room for a day', { left: 10, cap: 400, period: '2026-12-21' }, [70], null]
  ])('says when a cap ends for %s', (_of, key, lastWeek, day) => {
    expect(endOfCap(key, lastWeek, at('2026-12-21T12:00:00Z'))).toBe(day)
  })
})
