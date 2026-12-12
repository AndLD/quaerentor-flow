import { DomainRuleViolation } from '../../src/items/domain-rule-violation.js'
import { createTimeWindow } from '../../src/items/time-window.js'

describe('createTimeWindow', () => {
  const from = new Date('2026-12-01T05:00:00Z')

  it('keeps a start before its end', () => {
    const to = new Date('2026-12-01T14:00:00Z')
    expect(createTimeWindow(from, to)).toEqual({ from, to })
  })

  it('accepts an empty window, whose start is its end', () => {
    expect(createTimeWindow(from, from)).toEqual({ from, to: from })
  })

  it('refuses a start after its end', () => {
    expect(() => createTimeWindow(from, new Date('2026-12-01T04:59:59Z'))).toThrow(DomainRuleViolation)
  })
})
