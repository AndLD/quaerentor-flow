import { randomUUID } from 'node:crypto'
import { TRIAL_DAYS, TRIAL_STATE } from '@quaerentor/contracts'
import { NOTIFICATION_KIND, type Notice, type Notifier } from '@quaerentor/kernel'
import { TRIAL_REFUSAL, Trials, type StoredTrial, noticeWindows } from '../../src/billing/application/trials.js'
import { MemoryTrials } from '../support/memory-trials.js'

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

describe('the trial (task 17.4)', () => {
  let now = new Date('2027-01-10T12:00:00Z')
  const clock = { now: (): Date => now }
  const later = (ms: number): void => {
    now = new Date(now.getTime() + ms)
  }
  let store: MemoryTrials
  let open: Set<string> | 'everyone'
  let told: { userId: string; notice: Notice }[]
  let ended: StoredTrial[]
  let trials: Trials
  const ada = 'ada'

  beforeEach(() => {
    now = new Date('2027-01-10T12:00:00Z')
    store = new MemoryTrials()
    open = new Set()
    told = []
    ended = []
    const notifier = {
      tell: (userId: string, notice: Notice) => Promise.resolve(void told.push({ userId, notice }))
    } as unknown as Notifier
    trials = new Trials(
      store,
      { isOpenFor: (userId) => Promise.resolve(open === 'everyone' || (userId !== null && open.has(userId))) },
      notifier,
      (trial) => Promise.resolve(void ended.push(trial)),
      clock,
      randomUUID
    )
  })

  describe('where a person stands', () => {
    it('is closed while buying is not open for them, and says how long it will last', async () => {
      expect(await trials.mine(ada)).toEqual({ state: TRIAL_STATE.Closed, days: 7, endsAt: null })
    })

    it('is available once buying is open for them, including an account made before the opening', async () => {
      open = new Set([ada])

      expect((await trials.mine(ada)).state).toBe(TRIAL_STATE.Available)
      expect((await trials.mine('grace')).state).toBe(TRIAL_STATE.Closed)
    })

    it('is covered for a person who holds the plan of the trial or a bigger one', async () => {
      open = 'everyone'
      store.plans.set(ada, 'pro')

      expect((await trials.mine(ada)).state).toBe(TRIAL_STATE.Covered)
    })
  })

  describe('beginning it', () => {
    it('begins a week of Pro by a press, where buying is open', async () => {
      open = new Set([ada])

      const result = await trials.start(ada)

      expect(result).toEqual({
        ok: true,
        value: { state: TRIAL_STATE.Running, days: 7, endsAt: '2027-01-17T12:00:00.000Z' }
      })
      expect(store.plans.get(ada)).toBe('pro')
      expect(await trials.mine(ada)).toEqual({
        state: TRIAL_STATE.Running,
        days: 7,
        endsAt: '2027-01-17T12:00:00.000Z'
      })
    })

    it('begins none while buying is closed for the person, and keeps nothing of the try', async () => {
      const result = await trials.start(ada)

      expect(result).toEqual({ ok: false, error: TRIAL_REFUSAL.BuyingClosed })
      expect(store.trials.size).toBe(0)
      expect(store.plans.get(ada)).toBeUndefined()
    })

    it('begins one for an account only once, even after it ended', async () => {
      open = 'everyone'
      await trials.start(ada)
      expect(await trials.start(ada)).toEqual({ ok: false, error: TRIAL_REFUSAL.Running })

      later(8 * DAY_MS)
      await trials.settle()

      expect(await trials.start(ada)).toEqual({ ok: false, error: TRIAL_REFUSAL.Used })
      expect((await trials.mine(ada)).state).toBe(TRIAL_STATE.Used)
    })

    it('begins none for a person who holds the plan already', async () => {
      open = 'everyone'
      store.plans.set(ada, 'custom')

      expect(await trials.start(ada)).toEqual({ ok: false, error: TRIAL_REFUSAL.Covered })
      expect(store.trials.size).toBe(0)
    })

    it('goes on to its end when buying is closed again', async () => {
      open = new Set([ada])
      await trials.start(ada)
      open = new Set()

      later(3 * DAY_MS)

      expect((await trials.mine(ada)).state).toBe(TRIAL_STATE.Running)
      await trials.settle()
      expect(store.plans.get(ada)).toBe('pro')
    })

    it('lasts the days that an admin set, for the trials that begin after the setting', async () => {
      open = 'everyone'
      await trials.start(ada)

      await trials.setDays(14, 'root')
      await trials.start('grace')

      expect(await trials.forAdmin()).toEqual({
        days: 14,
        changedAt: '2027-01-10T12:00:00.000Z',
        changedBy: { id: 'root', email: null }
      })
      expect((await trials.mine(ada)).endsAt).toBe('2027-01-17T12:00:00.000Z')
      expect((await trials.mine('grace')).endsAt).toBe('2027-01-24T12:00:00.000Z')
    })

    it('is a week until an admin sets it', async () => {
      expect(await trials.forAdmin()).toEqual({ days: TRIAL_DAYS.default, changedAt: null, changedBy: null })
    })
  })

  describe('an admin’s own try (the page of test payments, 17.15)', () => {
    it('begins whatever the switch says and uses up nothing of the admin’s own trial', async () => {
      const test = await trials.startTest(ada)
      expect(test.ok).toBe(true)
      expect(store.plans.get(ada)).toBe('pro')
      expect(await trials.startTest(ada)).toEqual({ ok: false, error: TRIAL_REFUSAL.Running })

      later(8 * DAY_MS)
      await trials.settle()
      open = 'everyone'

      expect(store.plans.get(ada)).toBe('free')
      expect((await trials.mine(ada)).state).toBe(TRIAL_STATE.Available)
      expect((await trials.start(ada)).ok).toBe(true)
    })

    it('is told of nothing by email', async () => {
      await trials.startTest(ada)

      later(5 * DAY_MS)
      await trials.settle()

      expect(told).toEqual([])
    })
  })

  describe('its end', () => {
    it('drops the account to the Free plan, and leaves the choice of what stays to the place that follows it', async () => {
      open = 'everyone'
      await trials.start(ada)
      later(7 * DAY_MS - HOUR_MS)
      await trials.settle()
      expect(store.plans.get(ada)).toBe('pro')
      expect(ended).toEqual([])

      later(HOUR_MS)
      await trials.settle()

      expect(store.plans.get(ada)).toBe('free')
      expect(ended.map(({ userId }) => userId)).toEqual([ada])
      expect(ended[0]?.endedAt).toEqual(now)
    })

    it('is taken once, however often the job looks', async () => {
      open = 'everyone'
      await trials.start(ada)
      later(7 * DAY_MS)

      await trials.settle()
      await trials.settle()

      expect(ended).toHaveLength(1)
    })

    it('never lowers a plan that the account holds by other means', async () => {
      open = 'everyone'
      store.otherwise.set(ada, 'plus')
      store.otherwise.set('grace', 'custom')
      await trials.start(ada)
      await trials.startTest('grace')
      expect(store.plans.get(ada)).toBe('pro')
      expect(store.plans.get('grace')).toBe('custom')

      later(8 * DAY_MS)
      await trials.settle()

      expect(store.plans.get(ada)).toBe('plus')
      expect(store.plans.get('grace')).toBe('custom')
    })
  })

  describe('the emails', () => {
    const kinds = (): string[] => told.map(({ notice }) => notice.kind)

    it('tells the user three days before the end, and on its last day, each once', async () => {
      open = 'everyone'
      await trials.start(ada)
      // A trial of a week begins with four days to the first notice

      await trials.settle()
      expect(told).toEqual([])

      later(4 * DAY_MS + HOUR_MS)
      await trials.settle()
      await trials.settle()
      expect(kinds()).toEqual([NOTIFICATION_KIND.TrialEnding])

      later(3 * DAY_MS - 2 * HOUR_MS)
      await trials.settle()
      await trials.settle()
      expect(kinds()).toEqual([NOTIFICATION_KIND.TrialEnding, NOTIFICATION_KIND.TrialLastDay])
      expect(told[0]).toMatchObject({
        userId: ada,
        notice: {
          params: { endsAt: '2027-01-17T12:00:00.000Z' },
          key: expect.stringContaining('trial-ending-') as string
        }
      })
    })

    it('tells a short trial only of its last day, and never says three days when fewer are left', async () => {
      open = 'everyone'
      await trials.setDays(2, 'root')
      await trials.start(ada)

      await trials.settle()
      expect(told).toEqual([])

      later(DAY_MS + HOUR_MS)
      await trials.settle()

      expect(kinds()).toEqual([NOTIFICATION_KIND.TrialLastDay])
    })

    it('tells a trial of one day of its last day at once', async () => {
      open = 'everyone'
      await trials.setDays(1, 'root')
      await trials.start(ada)

      await trials.settle()

      expect(kinds()).toEqual([NOTIFICATION_KIND.TrialLastDay])
    })

    it('does not say three days when the job was down through that day', async () => {
      open = 'everyone'
      await trials.start(ada)

      later(5 * DAY_MS + HOUR_MS)
      await trials.settle()

      expect(kinds()).toEqual([])
    })

    it('tells the windows of a trial from its end', () => {
      const trial = { endsAt: new Date('2027-01-17T12:00:00Z') } as StoredTrial

      expect(noticeWindows(trial)).toEqual({
        ending: [new Date('2027-01-14T12:00:00Z'), new Date('2027-01-15T12:00:00Z')],
        lastDay: [new Date('2027-01-16T12:00:00Z'), new Date('2027-01-17T12:00:00Z')]
      })
    })
  })
})
