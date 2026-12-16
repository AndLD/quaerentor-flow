import { localPathOf } from '../../src/lib/session/local-path'

describe('the path to go to after signing in', () => {
  it.each([
    ['/app', '/app'],
    ['/app/bots?page=2', '/app/bots?page=2'],
    ['/uk/app', '/app'],
    ['/en/admin/users', '/admin/users'],
    ['/en', '/'],
    ['/en?x=1', '/?x=1'],
    ['/english', '/english'],
    ['/app/../admin', '/admin'],
    ['/app#section', '/app']
  ])('keeps %s as %s', (raw, path) => {
    expect(localPathOf(raw)).toBe(path)
  })

  it.each([
    undefined,
    null,
    '',
    'app',
    '//example.com',
    '//example.com/app',
    '/\\example.com',
    '/\\/example.com',
    '/\t/example.com',
    '/\n/example.com',
    '/\t/',
    '/uk//example.com',
    '/app/..//example.com',
    '/uk/../..//example.com',
    '/.//example.com',
    'https://example.com/app',
    'javascript:alert(1)',
    ' /app'
  ])('ignores %j, which is not a path of this site', (raw) => {
    expect(localPathOf(raw)).toBeNull()
  })
})
