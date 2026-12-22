import { type Limit, UNLIMITED } from '@quaerentor/contracts'

/** Whether `used` has reached the limit, so that no more fits; an unlimited limit is never reached. */
export const reached = (used: number, limit: Limit): boolean => limit !== UNLIMITED && used >= limit
