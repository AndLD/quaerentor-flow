import type { SavePlanChoice } from '@quaerentor/contracts'
import { UNLIMITED } from '@quaerentor/kernel'
import {
  type BotStanding,
  type ChoiceBot,
  type ChoiceLimits,
  decide,
  itemRef,
  refusalOf,
  restsOf
} from '../../src/billing/application/plan-choice-rules.js'

const FREE: ChoiceLimits = { bots: 1, topicsPerBot: 2, fixedItemsPerBot: 0, guestsPerBot: 1 }
const PLUS: ChoiceLimits = { bots: 2, topicsPerBot: 10, fixedItemsPerBot: 3, guestsPerBot: 3 }

const bot = (
  id: string,
  day: number,
  over: Partial<{ standing: BotStanding; topics: number; items: number; guests: number }> = {}
): ChoiceBot => ({
  id,
  name: `bot ${id}`,
  createdAt: new Date(Date.UTC(2026, 11, day)),
  standing: over.standing ?? 'active',
  topics: Array.from({ length: over.topics ?? 3 }, (_, at) => ({
    id: `${id}-t${String(at + 1)}`,
    name: `topic ${String(at + 1)}`,
    items:
      at === 0
        ? Array.from({ length: over.items ?? 2 }, (_, item) => ({ id: `i${String(item + 1)}`, label: 'item' }))
        : []
  })),
  guests: Array.from({ length: over.guests ?? 0 }, (_, at) => ({
    userId: `${id}-g${String(at + 1)}`,
    label: 'guest',
    keepFirst: false,
    resting: false
  })),
  restedTopics: [],
  restedItems: []
})

const save = (over: Partial<SavePlanChoice>): SavePlanChoice => ({
  bots: [],
  topics: {},
  fixedItems: {},
  guests: {},
  ...over
})

describe('what stays active when a plan shrinks, by default (task 17.9)', () => {
  it('keeps the oldest bot and its first topics, and rests the rest', () => {
    const bots = [bot('b', 5), bot('a', 2), bot('c', 9)]

    const decision = decide(bots, FREE, null)

    expect([...decision.bots]).toEqual(['a'])
    expect([...(decision.topics.get('a') ?? [])]).toEqual(['a-t1', 'a-t2'])
    expect(restsOf(bots[1] as ChoiceBot, decision).topics).toEqual(['a-t3'])
  })

  it('rests every fixed item of a plan that allows none, and keeps the first ones of a plan that allows some', () => {
    const bots = [bot('a', 1, { items: 5 })]

    expect(restsOf(bots[0] as ChoiceBot, decide(bots, FREE, null)).items).toEqual([
      itemRef('a-t1', 'i1'),
      itemRef('a-t1', 'i2'),
      itemRef('a-t1', 'i3'),
      itemRef('a-t1', 'i4'),
      itemRef('a-t1', 'i5')
    ])
    expect(restsOf(bots[0] as ChoiceBot, decide(bots, PLUS, null)).items).toEqual([
      itemRef('a-t1', 'i4'),
      itemRef('a-t1', 'i5')
    ])
  })

  it('takes no place for a bot its user paused or the service paused for its own reason, so the next oldest keeps the place', () => {
    const bots = [bot('a', 1, { standing: 'paused' }), bot('b', 2, { standing: 'other' }), bot('c', 3), bot('d', 4)]

    expect([...decide(bots, FREE, null).bots]).toEqual(['c'])
  })

  it('counts a bot the plan paused among the candidates, so that it comes back when it is the oldest', () => {
    const bots = [bot('a', 1, { standing: 'resting' }), bot('b', 2)]

    expect([...decide(bots, FREE, null).bots]).toEqual(['a'])
    expect([...decide(bots, PLUS, null).bots]).toEqual(['a', 'b'])
  })

  it('keeps all of an unlimited plan, and at least one topic of a plan that allows none', () => {
    const bots = [bot('a', 1), bot('b', 2)]
    const unlimited: ChoiceLimits = { ...FREE, bots: UNLIMITED, topicsPerBot: UNLIMITED, fixedItemsPerBot: UNLIMITED }

    expect([...decide(bots, unlimited, null).bots]).toEqual(['a', 'b'])
    expect(decide(bots, unlimited, null).topics.get('a')?.size).toBe(3)
    expect([...(decide(bots, { ...FREE, topicsPerBot: 0 }, null).topics.get('a') ?? [])]).toEqual(['a-t1'])
  })

  it('leaves the guests to the room of the bot, oldest first, until the user names some', () => {
    const bots = [bot('a', 1, { guests: 3 })]

    expect(decide(bots, FREE, null).guests.size).toBe(0)
  })
})

describe('what the user chose (task 17.9)', () => {
  const bots = [bot('a', 1, { guests: 3 }), bot('b', 2), bot('c', 3)]

  it('puts the user’s bots, topics, items and guests in front of the default, within the limits', () => {
    const choice = save({
      bots: ['c'],
      topics: { c: ['c-t3', 'c-t1'] },
      guests: { c: [] }
    })

    const decision = decide(bots, FREE, { save: choice, limits: FREE })

    expect([...decision.bots]).toEqual(['c'])
    expect([...(decision.topics.get('c') ?? [])]).toEqual(['c-t3', 'c-t1'])
    expect(decision.guests.get('c')).toEqual([])
  })

  it('keeps exactly what the user named while the plan is the one they chose within, and gives back the places a bigger plan adds', () => {
    const named = save({ bots: ['c'] })

    expect([...decide(bots, FREE, { save: named, limits: FREE }).bots]).toEqual(['c'])
    expect([...decide(bots, PLUS, { save: named, limits: PLUS }).bots]).toEqual(['c'])
    const bigger = decide(bots, PLUS, { save: named, limits: FREE })
    expect([...bigger.bots]).toEqual(['c', 'a'])
    expect([...(bigger.topics.get('c') ?? [])]).toEqual(['c-t1', 'c-t2', 'c-t3'])
  })

  it('leaves the topics of a bot the user paused within the limits too, so that they are not left out for good', () => {
    const paused = [bot('p', 1, { standing: 'paused' })]

    expect(decide(paused, FREE, null).topics.get('p')?.size).toBe(2)
  })

  it('refuses more than the plan allows, and what the account does not hold', () => {
    expect(refusalOf(bots, FREE, save({ bots: ['a', 'b'] }))).toMatch(/more bots/)
    expect(refusalOf(bots, FREE, save({ bots: ['nobody'] }))).toMatch(/bot is named/)
    expect(refusalOf(bots, FREE, save({ bots: ['a', 'a'] }))).toMatch(/twice/)
    expect(refusalOf(bots, FREE, save({ bots: ['a'], topics: { a: ['a-t1', 'a-t2', 'a-t3'] } }))).toMatch(/more topics/)
    expect(refusalOf(bots, FREE, save({ bots: ['a'], topics: { a: [] } }))).toMatch(/at least one topic/)
    expect(refusalOf(bots, FREE, save({ bots: ['a'], topics: { a: ['b-t1'] } }))).toMatch(/does not have/)
    expect(refusalOf(bots, FREE, save({ bots: ['a'], topics: { b: ['b-t1'] } }))).toMatch(/not kept/)
    expect(refusalOf(bots, FREE, save({ bots: ['a'], fixedItems: { a: [itemRef('a-t1', 'i1')] } }))).toMatch(
      /more fixed items/
    )
    expect(refusalOf(bots, FREE, save({ bots: ['a'], guests: { a: ['a-g1', 'a-g2'] } }))).toMatch(/more guests/)
    expect(refusalOf(bots, FREE, save({ bots: ['a'], guests: { a: ['x'] } }))).toMatch(/does not have/)
  })

  it('accepts a choice within the limits, and a bot the user paused is not one to keep', () => {
    expect(
      refusalOf(
        bots,
        PLUS,
        save({ bots: ['a', 'c'], fixedItems: { a: [itemRef('a-t1', 'i2')] }, guests: { a: ['a-g3'] } })
      )
    ).toBeNull()
    expect(refusalOf([bot('p', 1, { standing: 'paused' })], PLUS, save({ bots: ['p'] }))).toMatch(/bot is named/)
  })

  it('keeps what the user named of the fixed items and the guests, and all of an unlimited plan, and refuses what the topics kept do not have', () => {
    const many = [bot('a', 1, { items: 3, guests: 3 })]
    const unlimited: ChoiceLimits = {
      bots: UNLIMITED,
      topicsPerBot: UNLIMITED,
      fixedItemsPerBot: UNLIMITED,
      guestsPerBot: 3
    }
    const named = save({
      bots: ['a'],
      topics: { a: ['a-t1'] },
      fixedItems: { a: [itemRef('a-t1', 'i2')] },
      guests: { a: ['a-g3', 'a-g1'] }
    })

    const decision = decide(many, PLUS, { save: named, limits: PLUS })
    const wider = decide(many, unlimited, { save: named, limits: FREE })

    expect([...(decision.items.get('a') ?? [])]).toEqual([itemRef('a-t1', 'i2')])
    expect(decision.guests.get('a')).toEqual(['a-g3', 'a-g1'])
    expect(wider.topics.get('a')?.size).toBe(3)
    expect(decide(many, unlimited, { save: named, limits: unlimited }).items.get('a')?.size).toBe(3)
    expect(
      refusalOf(many, PLUS, save({ bots: ['a'], topics: { a: ['a-t2'] }, fixedItems: { a: [itemRef('a-t1', 'i1')] } }))
    ).toMatch(/fixed item is named/)
    expect(
      refusalOf(
        many,
        unlimited,
        save({ bots: ['a'], fixedItems: { a: [itemRef('a-t1', 'i1'), itemRef('a-t1', 'i2'), itemRef('a-t1', 'i3')] } })
      )
    ).toBeNull()
    expect(refusalOf(many, PLUS, save({ bots: ['a'], guests: { a: ['a-g1', 'a-g1'] } }))).toMatch(/does not have/)
  })
})
