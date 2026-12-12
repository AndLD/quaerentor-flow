import { DomainRuleViolation } from './domain-rule-violation.js'

/** The span of publication times that a search run looks at: from `from` (inclusive) to `to` (exclusive), in UTC. */
export interface TimeWindow {
  readonly from: Date
  readonly to: Date
}

/** A time window whose start is not after its end. */
export function createTimeWindow(from: Date, to: Date): TimeWindow {
  if (from.getTime() > to.getTime()) {
    throw new DomainRuleViolation(`a time window starts at ${from.toISOString()}, after its end ${to.toISOString()}`)
  }
  return { from, to }
}
