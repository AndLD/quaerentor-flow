import { composeDigest, withItems, withoutItems } from '../../../../src/writing/domain/digest.js'
import { DomainRuleViolation } from '@quaerentor/kernel'
import type { Topic } from '../../../../src/writing/domain/topic.js'
import { aFilledFixedItem } from '../../../support/writing/builders/fixed-item.js'
import { aNewsItem } from '../../../support/writing/builders/news-item.js'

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
  it('makes no post of a run with no news item', () => {
    expect(composeDigest([], topics, 30)).toBeUndefined()
  })

  it('groups the items by topic in the order of the list and leaves the empty topics out', () => {
    const digest = composeDigest(
      [
        aNewsItem({ id: 'e1', placement: { topicId: 'energy' }, importance: 3 }),
        aNewsItem({ id: 'x1', placement: { topicId: 'economy' }, importance: 2 }),
        aNewsItem({ id: 'x2', placement: { topicId: 'economy' }, importance: 4 })
      ],
      topics,
      30
    )
    expect(digest?.sections.map((section) => section.topic.id)).toEqual(['economy', 'energy'])
    expect(ids(digest?.sections[0]?.items ?? [])).toEqual(['x2', 'x1'])
    expect(ids(digest?.listed ?? [])).toEqual(['x2', 'x1', 'e1'])
    expect(digest?.skipped).toEqual([])
  })

  it('lists every item of a run at the news limit', () => {
    const items = [1, 2, 3].map((n) => aNewsItem({ id: `i${String(n)}`, importance: n }))
    const digest = composeDigest(items, topics, 3)
    expect(ids(digest?.listed ?? [])).toEqual(['i3', 'i2', 'i1'])
    expect(digest?.skipped).toEqual([])
  })

  it('lists the most important items above the news limit and skips the others, the earlier item winning a tie', () => {
    const digest = composeDigest(
      [
        aNewsItem({ id: 'low', placement: { topicId: 'economy' }, importance: 1 }),
        aNewsItem({ id: 'tie-first', placement: { topicId: 'energy' }, importance: 3 }),
        aNewsItem({ id: 'tie-second', placement: { topicId: 'economy' }, importance: 3 }),
        aNewsItem({ id: 'top', placement: { topicId: 'armed-forces' }, importance: 5 })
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
        aNewsItem({ id: 'sys', placement: { topicId: 'local', partId: 'systemic' }, importance: 2 }),
        aNewsItem({ id: 'eco', placement: { topicId: 'economy' }, importance: 1 })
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

  it('leaves out a topic whose items are all over the news limit', () => {
    const digest = composeDigest(
      [
        aNewsItem({ id: 'city', placement: { topicId: 'local', partId: 'cities' }, importance: 1 }),
        aNewsItem({ id: 'eco', placement: { topicId: 'economy' }, importance: 5 })
      ],
      topics,
      1
    )
    expect(digest?.sections.map((section) => section.topic.id)).toEqual(['economy'])
    expect(ids(digest?.skipped ?? [])).toEqual(['city'])
  })

  it('refuses an item of a topic that is not in the list', () => {
    expect(() => composeDigest([aNewsItem({ placement: { topicId: 'weather' } })], topics, 30)).toThrow(
      DomainRuleViolation
    )
  })

  it.each([0, -1, 2.5, Number.NaN])('refuses the news limit %p', (limit) => {
    expect(() => composeDigest([aNewsItem()], topics, limit)).toThrow(/the news limit must be a whole number/)
  })
})

describe('withItems', () => {
  it('replaces the items by the ones of the same id in every place, keeping the grouping, the order and the skipped', () => {
    const digest = composeDigest(
      [
        aNewsItem({ id: 'a', importance: 5 }),
        aNewsItem({ id: 'b', importance: 4 }),
        aNewsItem({ id: 'c', importance: 1 })
      ],
      topics,
      2
    )
    if (digest === undefined) {
      throw new Error('no digest')
    }

    const corrected = withItems(digest, [aNewsItem({ id: 'b', title: 'Виправлено' })])

    expect(corrected.listed.map((item) => item.title)).toEqual(['Новина a', 'Виправлено'])
    expect(corrected.sections[0]?.items.map((item) => item.title)).toEqual(['Новина a', 'Виправлено'])
    expect(corrected.skipped).toEqual(digest.skipped)
  })
})

describe('composeDigest with fixed items (task 8.6)', () => {
  it('puts each filled item in its topic by position, outside the news limit, and shows a topic whose only item is fixed', () => {
    const digest = composeDigest(
      [aNewsItem({ id: 'e1', placement: { topicId: 'energy' }, importance: 3 })],
      topics,
      1,
      [aFilledFixedItem({ id: 'second', position: 2 }), aFilledFixedItem({ id: 'first', position: 1 })]
    )
    expect(digest?.sections.map((section) => section.topic.id)).toEqual(['economy', 'energy'])
    expect(ids(digest?.sections[0]?.fixed ?? [])).toEqual(['first', 'second'])
    expect(digest?.sections[0]?.items).toEqual([])
    expect(digest?.sections[1]?.fixed).toEqual([])
    expect(ids(digest?.listed ?? [])).toEqual(['e1'])
  })

  it('makes no post of a run with fixed items and no news item', () => {
    expect(composeDigest([], topics, 30, [aFilledFixedItem()])).toBeUndefined()
  })

  it('keeps the fixed items when the texts of the items are replaced', () => {
    const digest = composeDigest([aNewsItem({ id: 'x1', placement: { topicId: 'economy' } })], topics, 30, [
      aFilledFixedItem()
    ])
    const replaced = digest === undefined ? undefined : withItems(digest, [aNewsItem({ id: 'x1', title: 'Нове' })])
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
    aNewsItem({ id: 'a', placement: { topicId: 'economy' } }),
    aNewsItem({ id: 'b', placement: { topicId: 'local', partId: 'cities' } }),
    aNewsItem({ id: 'c', placement: { topicId: 'local', partId: 'systemic' } })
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
