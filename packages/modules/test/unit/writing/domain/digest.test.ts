import { composeDigest, withItems, withoutItems } from '../../../../src/writing/domain/digest.js'
import { DomainRuleViolation } from '@quaerentor/kernel'
import type { Topic } from '../../../../src/writing/domain/topic.js'
import { aFilledFixedItem } from '../../../support/writing/builders/fixed-item.js'
import { anItem } from '../../../support/writing/builders/item.js'

const economy: Topic = { id: 'economy', name: 'Економіка, фінанси та світ', parts: [] }
const armedForces: Topic = { id: 'armed-forces', name: 'ЗСУ, озброєння та міжнародна допомога', parts: [] }
const energy: Topic = { id: 'energy', name: 'Енергетика та побут', parts: [] }
const local: Topic = {
  id: 'local',
  name: 'Локальні',
  parts: [
    { id: 'cities', name: 'Міста та влада' },
    { id: 'systemic', name: 'Системні зміни' }
  ]
}
const topics = [economy, armedForces, energy, local]

const ids = (items: readonly { readonly id: string }[]): string[] => items.map((item) => item.id)

describe('composeDigest', () => {
  it('makes no post of a run with no item', () => {
    expect(composeDigest([], topics, 30)).toBeUndefined()
  })

  it('groups the items by topic in the order of the list and leaves the empty topics out', () => {
    const digest = composeDigest(
      [
        anItem({ id: 'e1', placement: { topicId: 'energy' }, importance: 3 }),
        anItem({ id: 'x1', placement: { topicId: 'economy' }, importance: 2 }),
        anItem({ id: 'x2', placement: { topicId: 'economy' }, importance: 4 })
      ],
      topics,
      30
    )
    expect(digest?.sections.map((section) => section.topic.id)).toEqual(['economy', 'energy'])
    expect(ids(digest?.sections[0]?.items ?? [])).toEqual(['x2', 'x1'])
    expect(ids(digest?.listed ?? [])).toEqual(['x2', 'x1', 'e1'])
    expect(digest?.skipped).toEqual([])
  })

  it('lists every item of a run at the item limit', () => {
    const items = [1, 2, 3].map((n) => anItem({ id: `i${String(n)}`, importance: n }))
    const digest = composeDigest(items, topics, 3)
    expect(ids(digest?.listed ?? [])).toEqual(['i3', 'i2', 'i1'])
    expect(digest?.skipped).toEqual([])
  })

  it('lists the most important items above the item limit and skips the others, the earlier item winning a tie', () => {
    const digest = composeDigest(
      [
        anItem({ id: 'low', placement: { topicId: 'economy' }, importance: 1 }),
        anItem({ id: 'tie-first', placement: { topicId: 'energy' }, importance: 3 }),
        anItem({ id: 'tie-second', placement: { topicId: 'economy' }, importance: 3 }),
        anItem({ id: 'top', placement: { topicId: 'armed-forces' }, importance: 5 })
      ],
      topics,
      2
    )
    expect(digest?.sections.map((section) => section.topic.id)).toEqual(['armed-forces', 'energy'])
    expect(ids(digest?.listed ?? [])).toEqual(['top', 'tie-first'])
    expect(ids(digest?.skipped ?? [])).toEqual(['tie-second', 'low'])
  })

  it('shows a topic in parts in the order of its parts and leaves an empty part out', () => {
    const digest = composeDigest(
      [
        anItem({ id: 'sys', placement: { topicId: 'local', partId: 'systemic' }, importance: 2 }),
        anItem({ id: 'eco', placement: { topicId: 'economy' }, importance: 1 })
      ],
      topics,
      30
    )
    const localSection = digest?.sections[1]
    expect(localSection?.topic).toBe(local)
    expect(localSection?.items).toEqual([])
    expect(localSection?.parts.map((entry) => [entry.part.id, ids(entry.items)])).toEqual([['systemic', ['sys']]])
    expect(ids(digest?.listed ?? [])).toEqual(['eco', 'sys'])
  })

  it('leaves out a topic whose items are all over the item limit', () => {
    const digest = composeDigest(
      [
        anItem({ id: 'city', placement: { topicId: 'local', partId: 'cities' }, importance: 1 }),
        anItem({ id: 'eco', placement: { topicId: 'economy' }, importance: 5 })
      ],
      topics,
      1
    )
    expect(digest?.sections.map((section) => section.topic.id)).toEqual(['economy'])
    expect(ids(digest?.skipped ?? [])).toEqual(['city'])
  })

  it('refuses an item of a topic that is not in the list', () => {
    expect(() => composeDigest([anItem({ placement: { topicId: 'weather' } })], topics, 30)).toThrow(
      DomainRuleViolation
    )
  })

  it.each([0, -1, 2.5, Number.NaN])('refuses the item limit %p', (limit) => {
    expect(() => composeDigest([anItem()], topics, limit)).toThrow(/the item limit must be a whole number/)
  })
})

describe('composeDigest with the limit of a topic (I-189)', () => {
  const limited = (topic: Topic, itemLimit: number): Topic[] =>
    topics.map((one) => (one === topic ? { ...topic, itemLimit } : one))
  const inTopic = (topicId: string, count: number, importance = 3): ReturnType<typeof anItem>[] =>
    Array.from({ length: count }, (_, index) =>
      anItem({ id: `${topicId}-${String(index + 1)}`, placement: { topicId }, importance: importance - index * 0.1 })
    )

  it('changes nothing when no topic has a limit', () => {
    const items = [...inTopic('economy', 4), ...inTopic('energy', 2)]
    const digest = composeDigest(items, topics, 30)
    expect(ids(digest?.listed ?? [])).toEqual([
      'economy-1',
      'economy-2',
      'economy-3',
      'economy-4',
      'energy-1',
      'energy-2'
    ])
    expect(digest?.skipped).toEqual([])
  })

  it('lists the most important items of a topic over its limit and skips the others', () => {
    const digest = composeDigest([...inTopic('economy', 4), ...inTopic('energy', 2)], limited(economy, 2), 30)
    expect(ids(digest?.sections[0]?.items ?? [])).toEqual(['economy-1', 'economy-2'])
    expect(ids(digest?.skipped ?? [])).toEqual(['economy-3', 'economy-4'])
    expect(ids(digest?.listed ?? [])).toEqual(['economy-1', 'economy-2', 'energy-1', 'energy-2'])
  })

  it('counts the limits of several topics each by itself', () => {
    const both = topics.map((one) => (one === economy || one === energy ? { ...one, itemLimit: 1 } : one))
    const digest = composeDigest(
      [...inTopic('economy', 3), ...inTopic('energy', 3), ...inTopic('armed-forces', 3)],
      both,
      30
    )
    expect(ids(digest?.listed ?? [])).toEqual([
      'economy-1',
      'armed-forces-1',
      'armed-forces-2',
      'armed-forces-3',
      'energy-1'
    ])
    expect(ids(digest?.skipped ?? [])).toEqual(['economy-2', 'energy-2', 'economy-3', 'energy-3'])
  })

  it('counts the limit of a topic before the limit of the post, so the places it leaves go to the others', () => {
    const items = [...inTopic('economy', 4, 5), ...inTopic('energy', 3, 2)]
    const withoutTopicLimit = composeDigest(items, topics, 4)
    expect(ids(withoutTopicLimit?.listed ?? [])).toEqual(['economy-1', 'economy-2', 'economy-3', 'economy-4'])

    const digest = composeDigest(items, limited(economy, 1), 4)
    expect(ids(digest?.listed ?? [])).toEqual(['economy-1', 'energy-1', 'energy-2', 'energy-3'])
    expect(ids(digest?.skipped ?? [])).toEqual(['economy-2', 'economy-3', 'economy-4'])
  })

  it('still applies the limit of the post to what the topics leave', () => {
    const items = [...inTopic('economy', 3, 5), ...inTopic('energy', 3, 2)]
    const digest = composeDigest(items, limited(economy, 2), 3)
    expect(ids(digest?.listed ?? [])).toEqual(['economy-1', 'economy-2', 'energy-1'])
    expect(ids(digest?.skipped ?? [])).toEqual(['economy-3', 'energy-2', 'energy-3'])
  })

  it('counts the whole of a topic shown in parts, not each part', () => {
    const cities = (id: string, importance: number): ReturnType<typeof anItem> =>
      anItem({ id, placement: { topicId: 'local', partId: 'cities' }, importance })
    const systemic = (id: string, importance: number): ReturnType<typeof anItem> =>
      anItem({ id, placement: { topicId: 'local', partId: 'systemic' }, importance })
    const digest = composeDigest(
      [cities('c1', 5), systemic('s1', 4), cities('c2', 3), systemic('s2', 2)],
      limited(local, 3),
      30
    )
    expect(ids(digest?.listed ?? [])).toEqual(['c1', 'c2', 's1'])
    expect(ids(digest?.skipped ?? [])).toEqual(['s2'])
  })

  it('does not count a fixed item against the limit of its topic, and keeps a topic with only a fixed item', () => {
    const digest = composeDigest(inTopic('economy', 3), limited(economy, 1), 30, [
      aFilledFixedItem({ id: 'one', position: 1 }),
      aFilledFixedItem({ id: 'two', position: 2 })
    ])
    expect(ids(digest?.sections[0]?.fixed ?? [])).toEqual(['one', 'two'])
    expect(ids(digest?.listed ?? [])).toEqual(['economy-1'])
    expect(ids(digest?.skipped ?? [])).toEqual(['economy-2', 'economy-3'])
  })

  it('lists what a topic leaves of the run when its limit is more than its items', () => {
    const digest = composeDigest(inTopic('economy', 2), limited(economy, 5), 30)
    expect(ids(digest?.listed ?? [])).toEqual(['economy-1', 'economy-2'])
    expect(digest?.skipped).toEqual([])
  })
})

describe('withItems', () => {
  it('replaces the items by the ones of the same id in every place, keeping the grouping, the order and the skipped', () => {
    const digest = composeDigest(
      [anItem({ id: 'a', importance: 5 }), anItem({ id: 'b', importance: 4 }), anItem({ id: 'c', importance: 1 })],
      topics,
      2
    )
    if (digest === undefined) {
      throw new Error('no digest')
    }

    const corrected = withItems(digest, [anItem({ id: 'b', title: 'Виправлено' })])

    expect(corrected.listed.map((item) => item.title)).toEqual(['Новина a', 'Виправлено'])
    expect(corrected.sections[0]?.items.map((item) => item.title)).toEqual(['Новина a', 'Виправлено'])
    expect(corrected.skipped).toEqual(digest.skipped)
  })
})

describe('composeDigest with fixed items (task 8.6)', () => {
  it('puts each filled item in its topic by position, outside the item limit, and shows a topic whose only item is fixed', () => {
    const digest = composeDigest([anItem({ id: 'e1', placement: { topicId: 'energy' }, importance: 3 })], topics, 1, [
      aFilledFixedItem({ id: 'second', position: 2 }),
      aFilledFixedItem({ id: 'first', position: 1 })
    ])
    expect(digest?.sections.map((section) => section.topic.id)).toEqual(['economy', 'energy'])
    expect(ids(digest?.sections[0]?.fixed ?? [])).toEqual(['first', 'second'])
    expect(digest?.sections[0]?.items).toEqual([])
    expect(digest?.sections[1]?.fixed).toEqual([])
    expect(ids(digest?.listed ?? [])).toEqual(['e1'])
  })

  it('makes no post of a run with fixed items and no item', () => {
    expect(composeDigest([], topics, 30, [aFilledFixedItem()])).toBeUndefined()
  })

  it('keeps the fixed items when the texts of the items are replaced', () => {
    const digest = composeDigest([anItem({ id: 'x1', placement: { topicId: 'economy' } })], topics, 30, [
      aFilledFixedItem()
    ])
    const replaced = digest === undefined ? undefined : withItems(digest, [anItem({ id: 'x1', title: 'Нове' })])
    expect(replaced?.sections[0]?.fixed).toEqual([aFilledFixedItem()])
  })
})

describe('withoutItems (I-16)', () => {
  const local: Topic = {
    id: 'local',
    name: 'Локальні',
    parts: [
      { id: 'cities', name: 'Міста' },
      { id: 'systemic', name: 'Зміни' }
    ]
  }
  const topics: Topic[] = [{ id: 'economy', name: 'Економіка', parts: [] }, local]
  const items = [
    anItem({ id: 'a', placement: { topicId: 'economy' } }),
    anItem({ id: 'b', placement: { topicId: 'local', partId: 'cities' } }),
    anItem({ id: 'c', placement: { topicId: 'local', partId: 'systemic' } })
  ]

  it('moves the items to the skipped ones and leaves out a part and a topic with nothing left', () => {
    const digest = composeDigest(items, topics, 3)
    const without = digest === undefined ? undefined : withoutItems(digest, new Set(['a', 'c']))

    expect(without?.listed.map((item) => item.id)).toEqual(['b'])
    expect(without?.skipped.map((item) => item.id)).toEqual(['a', 'c'])
    expect(without?.sections.map((section) => [section.topic.id, section.parts.map((entry) => entry.part.id)])).toEqual(
      [['local', ['cities']]]
    )
  })

  it('keeps a topic whose fixed item is still to show', () => {
    const digest = composeDigest(items, topics, 3, [aFilledFixedItem({ topicId: 'economy' })])
    const without = digest === undefined ? undefined : withoutItems(digest, new Set(['a']))

    expect(without?.sections.map((section) => section.topic.id)).toEqual(['economy', 'local'])
  })
})
