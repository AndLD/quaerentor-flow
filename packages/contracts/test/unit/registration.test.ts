import {
  confirmationCodeSchema,
  confirmSignUpSchema,
  forgotPasswordSchema,
  MIN_PASSWORD_LENGTH,
  newPasswordSchema,
  resendConfirmationSchema,
  resetPasswordSchema,
  signUpSchema
} from '../../src/index.js'

const password = 'a long enough one'
const signUp = { email: 'ann@example.com', password, language: 'uk', acceptsTerms: true }

describe('a password that someone chooses', () => {
  it('has at least ten characters, and none of white space at either end', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(10)
    expect(newPasswordSchema.safeParse('x'.repeat(10)).success).toBe(true)
    expect(newPasswordSchema.safeParse('a b c d e f g').success).toBe(true)
    expect(newPasswordSchema.safeParse('x'.repeat(256)).success).toBe(true)
  })

  it.each(['x'.repeat(9), 'x'.repeat(257), ` ${password}`, `${password} `, `${password}\n`])('refuses %j', (value) => {
    expect(newPasswordSchema.safeParse(value).success).toBe(false)
  })
})

describe('the code of a confirmation', () => {
  it('is six digits, trimmed', () => {
    expect(confirmationCodeSchema.parse(' 123456 ')).toBe('123456')
    expect(
      ['12345', '1234567', '12345a', '', '１２３４５６'].map((code) => confirmationCodeSchema.safeParse(code).success)
    ).toEqual([false, false, false, false, false])
  })
})

describe('the body of a sign-up', () => {
  it('holds an email, a new password, a language and the acceptance of the terms', () => {
    expect(signUpSchema.parse({ ...signUp, email: ' ann@example.com ' })).toEqual(signUp)
  })

  it.each([
    { ...signUp, acceptsTerms: false },
    { ...signUp, acceptsTerms: undefined },
    { ...signUp, language: 'ja' },
    { ...signUp, password: 'short' },
    { ...signUp, email: 'ann' },
    { ...signUp, more: 1 }
  ])('is refused otherwise', (body) => {
    expect(signUpSchema.safeParse(body).success).toBe(false)
  })
})

describe('the bodies of the confirmation and of the reset', () => {
  it('hold an email, and a code or a new password', () => {
    const email = 'ann@example.com'
    expect(confirmSignUpSchema.parse({ email, code: '123456' })).toEqual({ email, code: '123456' })
    expect(resendConfirmationSchema.parse({ email })).toEqual({ email })
    expect(forgotPasswordSchema.parse({ email })).toEqual({ email })
    expect(resetPasswordSchema.parse({ email, code: '123456', password })).toEqual({ email, code: '123456', password })
  })

  it.each([
    [confirmSignUpSchema, { email: 'ann@example.com', code: 'abc' }],
    [confirmSignUpSchema, { email: 'ann@example.com', code: '123456', more: 1 }],
    [resendConfirmationSchema, { email: 'ann@example.com', more: 1 }],
    [forgotPasswordSchema, { email: 'nobody' }],
    [resetPasswordSchema, { email: 'ann@example.com', code: '123456', password: 'short' }],
    [resetPasswordSchema, { email: 'ann@example.com', password }]
  ])('refuse a body that is none of them', (schema, body) => {
    expect(schema.safeParse(body).success).toBe(false)
  })
})
