import {
  avatarSchema,
  changeEmailSchema,
  changePasswordSchema,
  confirmEmailChangeSchema,
  updateAccountSchema
} from '../../src/index.js'

describe('the body of a change of the profile', () => {
  it('holds a name trimmed, a language and a time zone, any of them', () => {
    expect(updateAccountSchema.parse({ name: '  Ann  ' })).toEqual({ name: 'Ann' })
    expect(updateAccountSchema.parse({ name: '   ' })).toEqual({ name: '' })
    expect(updateAccountSchema.parse({ language: 'en', timeZone: 'Europe/Kyiv' })).toEqual({
      language: 'en',
      timeZone: 'Europe/Kyiv'
    })
    expect(updateAccountSchema.safeParse({ name: 'x'.repeat(80) }).success).toBe(true)
  })

  it.each([
    {},
    { name: 'x'.repeat(81) },
    { language: 'ja' },
    { timeZone: 'Mars/Olympus' },
    { name: 'Ann', email: 'a@b.c' }
  ])('is refused otherwise', (body) => {
    expect(updateAccountSchema.safeParse(body).success).toBe(false)
  })
})

describe('the bodies of the email, the password and the picture', () => {
  it('take an email trimmed, a code of six digits, and the two passwords', () => {
    expect(changeEmailSchema.parse({ email: ' a@example.com ', password: 'p' })).toEqual({
      email: 'a@example.com',
      password: 'p'
    })
    expect(confirmEmailChangeSchema.parse({ code: ' 123456 ' })).toEqual({ code: '123456' })
    expect(changePasswordSchema.parse({ currentPassword: ' any ', newPassword: 'a password of ten' })).toEqual({
      currentPassword: ' any ',
      newPassword: 'a password of ten'
    })
  })

  it.each([
    [changeEmailSchema, { email: 'a', password: 'p' }],
    [changeEmailSchema, { email: 'a@example.com' }],
    [confirmEmailChangeSchema, { code: '12345' }],
    [changePasswordSchema, { currentPassword: '', newPassword: 'a password of ten' }],
    [changePasswordSchema, { currentPassword: 'x', newPassword: 'short' }],
    [avatarSchema, { image: '' }],
    [avatarSchema, { image: 'not base64!' }],
    [avatarSchema, { image: 'A'.repeat(100_001) }],
    [avatarSchema, { image: 'AAAA', more: 1 }]
  ])('are refused otherwise', (schema, body) => {
    expect(schema.safeParse(body).success).toBe(false)
  })

  it('takes a picture in base64 up to what a request may hold', () => {
    expect(avatarSchema.safeParse({ image: '/9j/4AAQSkZJRg==' }).success).toBe(true)
    expect(avatarSchema.safeParse({ image: 'A'.repeat(100_000) }).success).toBe(true)
  })
})
