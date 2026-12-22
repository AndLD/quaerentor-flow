import { DEFAULT_SIGN_UP_LIMITS } from '../../src/accounts/application/sign-up-limits.js'
import { signUpLimitEnvironment, signUpLimitsOf } from '../../src/accounts/infrastructure/sign-up-limit-settings.js'
import { z } from 'zod'

const schema = z.object(signUpLimitEnvironment)

describe('the settings of the limits of the sign-up (I-153)', () => {
  it('are the defaults when the deployment sets none, and the numbers it sets otherwise', () => {
    expect(signUpLimitsOf(schema.parse({}))).toEqual(DEFAULT_SIGN_UP_LIMITS)
    expect(
      signUpLimitsOf(schema.parse({ SIGN_UP_LIMIT_PER_ADDRESS_AN_HOUR: '50', SIGN_UP_LIMIT_PER_EMAIL_AN_HOUR: '2' }))
    ).toEqual({ perAddress: 50, perEmail: 2 })
  })

  it.each(['0', '-1', '1.5', 'many', '1000001', ''])('refuse %j', (value) => {
    expect(schema.safeParse({ SIGN_UP_LIMIT_PER_EMAIL_AN_HOUR: value }).success).toBe(false)
  })
})
