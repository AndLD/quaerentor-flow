import { DomainRuleViolation } from '@quaerentor/kernel'
import type { Topic } from '../../../../src/writing/domain/topic.js'
import { resolvePlacement } from '../../../../src/writing/domain/topic-placement.js'

const economy: Topic = { id: 'economy', name: 'Економіка, фінанси та світ', parts: [] }
const local: Topic = {
  id: 'local',
  name: 'Локальні',
  parts: [
    { id: 'cities', name: 'Міста та влада' },
    { id: 'systemic', name: 'Системні зміни' }
  ]
}
const topics = [economy, local]

describe('resolvePlacement', () => {
  it('finds the one topic of an item', () => {
    expect(resolvePlacement({ topicId: 'economy' }, topics)).toEqual({ topic: economy })
  })

  it('finds the part of a topic shown in parts', () => {
    expect(resolvePlacement({ topicId: 'local', partId: 'systemic' }, topics)).toEqual({
      topic: local,
      part: local.parts[1]
    })
  })

  it('refuses a topic that is not in the list', () => {
    expect(() => resolvePlacement({ topicId: 'weather' }, topics)).toThrow(/"weather" is not in the topic list/)
  })

  it('refuses a part of a topic that has none', () => {
    expect(() => resolvePlacement({ topicId: 'economy', partId: 'cities' }, topics)).toThrow(DomainRuleViolation)
  })

  it('refuses an item of a topic in parts that names no part', () => {
    expect(() => resolvePlacement({ topicId: 'local' }, topics)).toThrow(/"undefined" is none of them/)
  })

  it('refuses a part the topic does not have', () => {
    expect(() => resolvePlacement({ topicId: 'local', partId: 'villages' }, topics)).toThrow(DomainRuleViolation)
  })
})
