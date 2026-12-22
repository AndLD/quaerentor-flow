import { type Limit, UNLIMITED } from '@quaerentor/contracts'

export { type Limit, UNLIMITED }

/** Whether `size` is more than the limit allows; nothing is more than an unlimited limit allows. */
export const exceeds = (size: number, limit: Limit): boolean => limit !== UNLIMITED && size > limit

/** Whether `used` has reached the limit, so that no more is allowed; an unlimited limit is never reached. */
export const reached = (used: number, limit: Limit): boolean => limit !== UNLIMITED && used >= limit

/** What is left of a limit after `used`: never below zero, and unlimited where the limit is. */
export const leftOf = (limit: Limit, used: number): Limit =>
  limit === UNLIMITED ? UNLIMITED : Math.max(0, limit - used)

/** The smaller of a number and a limit: the number itself where the limit is unlimited. */
export const atMost = (size: number, limit: Limit): number => (limit === UNLIMITED ? size : Math.min(size, limit))

/** The larger of two limits, unlimited being the largest: a raised limit never lowers what the plan gives. */
export const larger = (a: Limit, b: Limit): Limit => (a === UNLIMITED || b === UNLIMITED ? UNLIMITED : Math.max(a, b))
