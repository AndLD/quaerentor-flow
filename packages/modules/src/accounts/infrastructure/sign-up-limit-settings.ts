import { z } from 'zod'
import { DEFAULT_SIGN_UP_LIMITS, type SignUpLimitSettings } from '../application/sign-up-limits.js'

/** The limits of the sign-up (I-153), all with defaults, so none has to be set. */
export const signUpLimitEnvironment = {
  /** The most sign-ups one network address may ask in an hour. */
  SIGN_UP_LIMIT_PER_ADDRESS_AN_HOUR: z.coerce
    .number()
    .int()
    .positive()
    .max(1_000_000)
    .default(DEFAULT_SIGN_UP_LIMITS.perAddress),
  /** The most sign-ups one email may be asked for in an hour. */
  SIGN_UP_LIMIT_PER_EMAIL_AN_HOUR: z.coerce
    .number()
    .int()
    .positive()
    .max(1_000_000)
    .default(DEFAULT_SIGN_UP_LIMITS.perEmail)
}

/** The numbers of the limits, from an environment that was checked by `signUpLimitEnvironment`. */
export function signUpLimitsOf(environment: {
  readonly SIGN_UP_LIMIT_PER_ADDRESS_AN_HOUR: number
  readonly SIGN_UP_LIMIT_PER_EMAIL_AN_HOUR: number
}): SignUpLimitSettings {
  return {
    perAddress: environment.SIGN_UP_LIMIT_PER_ADDRESS_AN_HOUR,
    perEmail: environment.SIGN_UP_LIMIT_PER_EMAIL_AN_HOUR
  }
}
