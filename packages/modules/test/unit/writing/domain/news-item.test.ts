import { DomainRuleViolation } from '@quaerentor/kernel'
import type { NewsItemFields } from '../../../../src/writing/domain/news-item.js'
import { leaveOutNewsItem, listNewsItem, skipNewsItem, takeNewsItem } from '../../../../src/writing/domain/news-item.js'
import { NewsItemState } from '../../../../src/writing/domain/news-item-state.js'
import { aNewsItem } from '../../../support/writing/builders/news-item.js'

const fields: NewsItemFields = {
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

describe('takeNewsItem', () => {
  it('takes an item in the taken state, with its one topic', () => {
    const item = takeNewsItem(fields)
    expect(item.state).toBe(NewsItemState.Taken)
    expect(item.placement).toEqual({ topicId: 'economy' })
  })

  it.each([
    ['id', { id: ' ' }],
    ['run id', { runId: '' }],
    ['title', { title: '' }],
    ['link', { link: '' }],
    ['topic', { placement: { topicId: '' } }]
  ])('refuses an item with no %s', (name, change) => {
    expect(() => takeNewsItem({ ...fields, ...change })).toThrow(`a news item needs a ${name}`)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('refuses an importance of %s', (importance) => {
    expect(() => takeNewsItem({ ...fields, importance })).toThrow(DomainRuleViolation)
  })
})

describe('listNewsItem and skipNewsItem', () => {
  const taken = takeNewsItem(fields)

  it('lists a taken item', () => {
    expect(listNewsItem(taken).state).toBe(NewsItemState.Listed)
  })

  it('skips a taken item', () => {
    expect(skipNewsItem(taken).state).toBe(NewsItemState.Skipped)
  })

  it('leaves the taken item as it was', () => {
    listNewsItem(taken)
    expect(taken.state).toBe(NewsItemState.Taken)
  })

  it('refuses to settle an item twice', () => {
    expect(() => skipNewsItem(listNewsItem(taken))).toThrow('the news item item-1 is already listed')
    expect(() => listNewsItem(skipNewsItem(taken))).toThrow('the news item item-1 is already skipped')
  })
})

describe('leaveOutNewsItem (I-16)', () => {
  it('skips an item its post took or listed, and refuses one already skipped', () => {
    const item = aNewsItem()
    expect(leaveOutNewsItem(item).state).toBe(NewsItemState.Skipped)
    expect(leaveOutNewsItem(listNewsItem(item)).state).toBe(NewsItemState.Skipped)
    expect(() => leaveOutNewsItem(skipNewsItem(item))).toThrow(DomainRuleViolation)
  })
})
