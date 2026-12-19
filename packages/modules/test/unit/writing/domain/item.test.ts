import { DomainRuleViolation } from '@quaerentor/kernel'
import type { ItemFields } from '../../../../src/writing/domain/item.js'
import { leaveOutItem, listItem, skipItem, takeItem } from '../../../../src/writing/domain/item.js'
import { ItemState } from '../../../../src/writing/domain/item-state.js'
import { anItem } from '../../../support/writing/builders/item.js'

const fields: ItemFields = {
  id: 'item-1',
  runId: 'run-1',
  title: 'НБУ зберіг облікову ставку',
  link: 'https://example.com/news/1',
  source: 'example.com',
  summary: 'Облікова ставка лишилася на рівні 15,5 %.',
  publishedAt: new Date('2026-12-01T09:00:00Z'),
  placement: { topicId: 'economy' },
  importance: 7
}

describe('takeItem', () => {
  it('takes an item in the taken state, with its one topic', () => {
    const item = takeItem(fields)
    expect(item.state).toBe(ItemState.Taken)
    expect(item.placement).toEqual({ topicId: 'economy' })
  })

  it.each([
    ['id', { id: ' ' }],
    ['run id', { runId: '' }],
    ['title', { title: '' }],
    ['link', { link: '' }],
    ['topic', { placement: { topicId: '' } }]
  ])('refuses an item with no %s', (name, change) => {
    expect(() => takeItem({ ...fields, ...change })).toThrow(`an item needs a ${name}`)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('refuses an importance of %s', (importance) => {
    expect(() => takeItem({ ...fields, importance })).toThrow(DomainRuleViolation)
  })
})

describe('listItem and skipItem', () => {
  const taken = takeItem(fields)

  it('lists a taken item', () => {
    expect(listItem(taken).state).toBe(ItemState.Listed)
  })

  it('skips a taken item', () => {
    expect(skipItem(taken).state).toBe(ItemState.Skipped)
  })

  it('leaves the taken item as it was', () => {
    listItem(taken)
    expect(taken.state).toBe(ItemState.Taken)
  })

  it('refuses to settle an item twice', () => {
    expect(() => skipItem(listItem(taken))).toThrow('the item item-1 is already listed')
    expect(() => listItem(skipItem(taken))).toThrow('the item item-1 is already skipped')
  })
})

describe('leaveOutItem (I-16)', () => {
  it('skips an item its post took or listed, and refuses one already skipped', () => {
    const item = anItem()
    expect(leaveOutItem(item).state).toBe(ItemState.Skipped)
    expect(leaveOutItem(listItem(item)).state).toBe(ItemState.Skipped)
    expect(() => leaveOutItem(skipItem(item))).toThrow(DomainRuleViolation)
  })
})
