import { ADMIN_MENU_COOKIE, foldsCookie, parseFolds } from '../../src/lib/admin/menu-folds'

describe('the folded groups of the admin menu', () => {
  it('reads the keys a cookie names, and nothing that is not a key', () => {
    expect(parseFolds(undefined)).toEqual([])
    expect(parseFolds('')).toEqual([])
    expect(parseFolds('bots%2Cservice')).toEqual(['bots', 'service'])
    expect(parseFolds('bots,<script>,Users,x'.replaceAll(',', '%2C'))).toEqual(['bots', 'x'])
    expect(parseFolds('%E0%A4%A')).toEqual([])
  })

  it('writes the cookie for the whole site, for a year, and Secure on https only', () => {
    const plain = foldsCookie(['bots', 'service'], false)
    expect(plain).toBe(`${ADMIN_MENU_COOKIE}=bots%2Cservice; Path=/; Max-Age=31536000; SameSite=Lax`)
    expect(foldsCookie([], true)).toBe(`${ADMIN_MENU_COOKIE}=; Path=/; Max-Age=31536000; SameSite=Lax; Secure`)
    expect(parseFolds(plain.split('=')[1]?.split(';')[0])).toEqual(['bots', 'service'])
  })
})
