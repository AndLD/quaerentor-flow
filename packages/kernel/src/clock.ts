/** The time source of the service: code reads the time from an injected Clock, never from `Date.now()`. */
export interface Clock {
  now(): Date
}

export const systemClock: Clock = { now: () => new Date() }
