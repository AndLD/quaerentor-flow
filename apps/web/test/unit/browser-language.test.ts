import { withoutRussianPreference } from '../../src/i18n/browser-language'

const read = (asked: string | null): string | null =>
  withoutRussianPreference(new Headers(asked === null ? {} : { 'accept-language': asked })).get('accept-language')

describe('the languages a browser asks for (I-91)', () => {
  it.each([
    ['ru', 'uk'],
    ['ru-RU,ru;q=0.9,en;q=0.8', 'uk-RU,uk;q=0.9,en;q=0.8'],
    ['en-US,ru;q=0.5', 'en-US,uk;q=0.5'],
    ['RU', 'uk']
  ])('reads %s as Ukrainian: %s', (asked, expected) => {
    expect(read(asked)).toBe(expected)
  })

  it.each(['uk', 'en-GB,en;q=0.8', 'ruthenian', 'pt-BR'])('leaves %s as it is', (asked) => {
    expect(read(asked)).toBe(asked)
  })

  it('has nothing to change where the browser asks for nothing', () => {
    expect(read(null)).toBeNull()
  })
})
