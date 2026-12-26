import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { EmojiGroup } from '../../src/lib/emoji/emoji-list'
import { searchEmoji } from '../../src/lib/emoji/emoji-list'

// Task 26.3: the names of the emoji are in `public/emoji/de.json` (made by `npm run generate:emoji`), and the search finds a German word however it is typed

const file = JSON.parse(readFileSync(join(__dirname, '../../public/emoji/de.json'), 'utf8')) as {
  groups: { key: string; name: string; emoji: [string, string, string, ...string[]][] }[]
}
const groups: EmojiGroup[] = file.groups.map(({ key, name, emoji }) => ({
  key,
  name,
  emoji: emoji.map(([character, label, words, ...tones]) => ({ emoji: character, name: label, words, tones }))
}))

describe('the list of emoji in German', () => {
  it('names the emoji in German and not in another language', () => {
    const grin = groups.flatMap((group) => group.emoji).find((entry) => entry.emoji === '😀')
    expect(grin?.name).toBe('grinsendes Gesicht')
    expect(groups.flatMap((group) => group.emoji).some((entry) => /\p{Script=Cyrillic}/u.test(entry.name))).toBe(false)
  })

  it('finds a word with an umlaut or an ß however it is typed', () => {
    const found = (query: string): string[] => searchEmoji(groups, query).map((entry) => entry.emoji)
    expect(found('fröhlich')).toContain('😀')
    expect(found('frohlich')).toEqual(found('fröhlich'))
    expect(found('FROEHLICH').length).toBeLessThanOrEqual(found('fröhlich').length)
    expect(found('großen augen')).toContain('😃')
    expect(found('grossen augen')).toEqual(found('großen augen'))
  })

  it('keeps the marks of a Cyrillic letter, as the lists of Ukrainian and Russian need', () => {
    const entry = { emoji: '🙂', name: 'єнот йод', words: 'їжак', tones: [] }
    expect(searchEmoji([{ key: 'k', name: 'n', emoji: [entry] }], 'йод')).toEqual([entry])
    expect(searchEmoji([{ key: 'k', name: 'n', emoji: [entry] }], 'иод')).toEqual([])
  })
})
