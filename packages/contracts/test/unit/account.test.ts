import { signInSchema } from '../../src/index.js'

describe('the body of a sign-in', () => {
  it('holds an email, trimmed, and a password as it was typed', () => {
    expect(signInSchema.parse({ email: ' ann@example.com ', password: ' a b ' })).toEqual({
      email: 'ann@example.com',
      password: ' a b '
    })
  })

  it.each([
    { email: 'ann', password: 'x' },
    { email: 'ann@example.com', password: '' },
    { email: 'ann@example.com', password: 'x'.repeat(257) },
    { email: `${'a'.repeat(250)}@example.com`, password: 'x' },
    { email: 'ann@example.com', password: 'x', more: 1 }
  ])('is refused otherwise', (body) => {
    expect(signInSchema.safeParse(body).success).toBe(false)
  })
})
