import { PLAN_CHOICE_BOT_STATE } from '@quaerentor/contracts'
import { NOTIFICATION_KIND, type Notice } from '@quaerentor/kernel'
import { afterTrialEnd, PlanChoices, reportedTo } from '../../src/billing/application/plan-choices.js'
import type { Limits } from '../../src/plans/index.js'
import { type MemoryChoiceBot, MemoryPlanChoices } from '../support/memory-plan-choices.js'

const FREE = { bots: 1, topicsPerBot: 2, fixedItemsPerBot: 0, guestsPerBot: 1 } as Limits
const PRO = { bots: 5, topicsPerBot: 12, fixedItemsPerBot: 5, guestsPerBot: 10 } as Limits
const ada = 'ada'

const bot = (id: string, day: number, over: Partial<MemoryChoiceBot> = {}): MemoryChoiceBot => ({
  id,
  name: `bot ${id}`,
  createdAt: new Date(Date.UTC(2026, 11, day)),
  standing: 'active',
  topics: [1, 2, 3].map((at) => ({
    id: `${id}-t${String(at)}`,
    name: `topic ${String(at)}`,
    items: at === 1 ? [{ id: 'i1', label: 'item' }] : []
  })),
  guests: [],
  restedTopics: [],
  restedItems: [],
  ...over
})

describe('the choice of what stays active when a plan shrinks (task 17.9)', () => {
  let store: MemoryPlanChoices
  let limits: Limits
  let choices: PlanChoices
  let told: { userId: string; notice: Notice }[]
  let synced: string[]
  let rooms: number
  const now = new Date('2027-01-20T12:00:00Z')

  beforeEach(() => {
    store = new MemoryPlanChoices()
    limits = FREE
    told = []
    synced = []
    rooms = 0
    store.owned.set(ada, [bot('a', 1), bot('b', 2), bot('c', 3), bot('p', 4, { standing: 'paused' })])
    choices = new PlanChoices(
      store,
      {
        limits: { limitsOf: () => Promise.resolve(limits) },
        schedules: { syncSchedule: (_user: string, botId: string) => Promise.resolve(void synced.push(botId)) },
        guests: { applyTo: () => Promise.resolve(++rooms) }
      },
      { tell: (userId: string, notice: Notice) => Promise.resolve(void told.push({ userId, notice })) } as never,
      { now: () => now }
    )
  })

  const standing = (id: string): string | undefined => store.owned.get(ada)?.find((bot) => bot.id === id)?.standing

  it('changes nothing of an account whose plan did not shrink, however far it is over the limits', async () => {
    await choices.settle()

    expect(store.changes).toEqual([])
    expect(['a', 'b', 'c', 'p'].map(standing)).toEqual(['active', 'active', 'active', 'paused'])
    expect(told).toEqual([])
    expect(await choices.mine(ada)).toMatchObject({ open: false, chosen: false, bots: [] })
  })

  it('keeps the oldest bot and its first topics, pauses the rest, leaves the user’s own pause, and tells the user once', async () => {
    store.shrink(ada, 'pro', 'free', now)

    await choices.settle()
    await choices.settle()

    expect(['a', 'b', 'c', 'p'].map(standing)).toEqual(['active', 'resting', 'resting', 'paused'])
    expect(store.owned.get(ada)?.[0]?.restedTopics).toEqual(['a-t3'])
    expect(store.owned.get(ada)?.[0]?.restedItems).toEqual(['a-t1/i1'])
    // What the user paused themself keeps the plan's limits of topics and fixed items too, for when they resume it
    expect(store.owned.get(ada)?.[3]?.restedTopics).toEqual(['p-t3'])
    expect([...new Set(synced)].toSorted()).toEqual(['a', 'b', 'c'])
    expect(told).toHaveLength(1)
    expect(told[0]).toMatchObject({
      userId: ada,
      notice: { kind: NOTIFICATION_KIND.PlanChoice, params: { toPlan: 'free', bots: 2, topics: 2, fixedItems: 2 } }
    })
    expect(rooms).toBeGreaterThan(0)
  })

  it('pauses nothing and tells nobody when the smaller plan still holds everything, and closes the row', async () => {
    const small = bot('a', 1)
    store.owned.set(ada, [{ ...small, topics: small.topics.slice(0, 1).map((topic) => ({ ...topic, items: [] })) }])
    store.shrink(ada, 'pro', 'free', now)

    await choices.settle()

    expect(told).toEqual([])
    expect(store.rows.has(ada)).toBe(false)
  })

  it('gives back what the plan paused and rested when the plan allows it again, and closes the row', async () => {
    store.shrink(ada, 'pro', 'free', now)
    await choices.settle()
    limits = PRO

    await choices.settle()

    expect(['a', 'b', 'c', 'p'].map(standing)).toEqual(['active', 'active', 'active', 'paused'])
    expect(store.owned.get(ada)?.[0]?.restedTopics).toEqual([])
    expect(store.rows.has(ada)).toBe(false)
  })

  it('gives back only as much as the plan allows, the oldest first, and never pauses on the way back', async () => {
    store.shrink(ada, 'pro', 'free', now)
    await choices.settle()
    // The bot the user paused themself holds its place, so a plan of three gives back one
    limits = { ...FREE, bots: 3 }

    await choices.settle()

    expect(['a', 'b', 'c'].map(standing)).toEqual(['active', 'active', 'resting'])
    limits = FREE
    await choices.settle()
    expect(['a', 'b', 'c'].map(standing)).toEqual(['active', 'active', 'resting'])
  })

  it('pauses by the user’s choice the bots they leave out, and keeps their preference for a later shrink', async () => {
    store.shrink(ada, 'pro', 'free', now)
    await choices.settle()

    const saved = await choices.save(ada, { bots: ['c'], topics: { c: ['c-t3'] }, fixedItems: {}, guests: {} })

    expect(saved.ok).toBe(true)
    expect(['a', 'b', 'c'].map(standing)).toEqual(['resting', 'resting', 'active'])
    expect(store.owned.get(ada)?.[2]?.restedTopics).toEqual(['c-t1', 'c-t2'])
    expect(told).toHaveLength(1)
    const mine = await choices.mine(ada)
    // Asking again tops up nothing: the user kept fewer than the plan allows, and that is their choice
    expect(['a', 'b', 'c'].map(standing)).toEqual(['resting', 'resting', 'active'])
    expect(mine).toMatchObject({ open: true, chosen: true })
    expect(mine.bots.map(({ id, state }) => [id, state])).toEqual([
      ['a', PLAN_CHOICE_BOT_STATE.Resting],
      ['b', PLAN_CHOICE_BOT_STATE.Resting],
      ['c', PLAN_CHOICE_BOT_STATE.Active],
      ['p', PLAN_CHOICE_BOT_STATE.Paused]
    ])

    // A later shrink while the row is open applies again, and the bot the user chose is the one kept
    store.shrink(ada, 'free', 'free', new Date(now.getTime() + 1000))
    await choices.settle()
    expect(['a', 'b', 'c'].map(standing)).toEqual(['resting', 'resting', 'active'])
    expect(told).toHaveLength(1)
  })

  it('does not set a bot the plan paused going when the user pauses the one kept, and never resumes what the user or the service paused', async () => {
    store.shrink(ada, 'pro', 'free', now)
    await choices.settle()
    const kept = store.owned.get(ada)?.[0]
    if (kept !== undefined) kept.standing = 'paused'

    await choices.settle()
    await choices.settle()

    expect(['a', 'b', 'c', 'p'].map(standing)).toEqual(['paused', 'resting', 'resting', 'paused'])
  })

  it('refuses a choice of more than the plan allows and one for an account whose plan did not shrink, and changes nothing', async () => {
    expect((await choices.save(ada, { bots: ['a'], topics: {}, fixedItems: {}, guests: {} })).ok).toBe(false)
    store.shrink(ada, 'pro', 'free', now)
    await choices.settle()
    const changes = store.changes.length

    const refused = await choices.save(ada, { bots: ['a', 'b'], topics: {}, fixedItems: {}, guests: {} })

    expect(refused).toMatchObject({ ok: false, error: expect.stringMatching(/more bots/) as unknown })
    expect(store.changes).toHaveLength(changes)
    expect(standing('a')).toBe('active')
  })

  it('applies the shrink of one account at once when asked, as the end of a trial does, and only the one that waits', async () => {
    store.shrink(ada, 'pro', 'free', now)

    await choices.settleFor(ada)
    await choices.settleFor('nobody')

    expect(['a', 'b', 'c'].map(standing)).toEqual(['active', 'resting', 'resting'])
  })

  it('names the guests the owner keeps for the room of the bot to place first', async () => {
    store.owned.set(ada, [
      bot('a', 1, {
        guests: ['g1', 'g2', 'g3'].map((userId) => ({ userId, label: userId, keepFirst: false, resting: false }))
      })
    ])
    store.shrink(ada, 'pro', 'free', now)
    await choices.settle()

    await choices.save(ada, { bots: ['a'], topics: {}, fixedItems: {}, guests: { a: ['g3'] } })

    expect(store.owned.get(ada)?.[0]?.guests.map(({ userId, keepFirst }) => [userId, keepFirst])).toEqual([
      ['g1', false],
      ['g2', false],
      ['g3', true]
    ])
  })

  it('applies the shrink of the account of a trial that ended, and reports a pass that failed with its account', async () => {
    store.shrink(ada, 'pro', 'free', now)

    await afterTrialEnd(choices)({ userId: ada })

    expect(['a', 'b', 'c'].map(standing)).toEqual(['active', 'resting', 'resting'])
    const lines: unknown[] = []
    reportedTo({ error: (fields, message) => void lines.push([fields, message]) })(new Error('the store is away'), ada)
    expect(lines).toEqual([
      [
        { error: expect.stringContaining('the store is away') as unknown, userId: ada },
        'what stays active was not applied'
      ]
    ])
  })

  it('reports a pass that fails and goes on to the next account', async () => {
    store.shrink(ada, 'pro', 'free', now)
    store.shrink('bob', 'pro', 'free', now)
    store.owned.set('bob', [bot('x', 1), bot('y', 2)])
    const failures: string[] = []
    const failingStore = Object.create(store) as MemoryPlanChoices
    failingStore.bots = (userId: string) => (userId === ada ? Promise.reject(new Error('away')) : store.bots(userId))
    const failing = new PlanChoices(
      failingStore,
      {
        limits: { limitsOf: () => Promise.resolve(limits) },
        schedules: { syncSchedule: () => Promise.resolve() },
        guests: { applyTo: () => Promise.resolve(0) }
      },
      { tell: () => Promise.resolve() } as never,
      { now: () => now },
      (_error, userId) => void failures.push(userId)
    )

    await failing.settle()

    expect(failures).toEqual([ada])
    expect(store.owned.get('bob')?.map(({ standing }) => standing)).toEqual(['active', 'resting'])
  })
})
