import { entryOfCharacter, type EmojiGroup, searchEmoji, withTone } from '../../src/lib/emoji/emoji-list'
import {
  MAX_RECENT,
  readRecentEmoji,
  readSkinTone,
  rememberEmoji,
  rememberSkinTone
} from '../../src/lib/emoji/emoji-memory'

describe('what the picker of emoji keeps in the browser', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('keeps the emoji used last, newest first, with no repeat and no more than the limit', () => {
    for (let index = 0; index < MAX_RECENT + 4; index += 1) rememberEmoji(`e${String(index)}`)
    rememberEmoji('e10')

    const recent = readRecentEmoji()

    expect(recent).toHaveLength(MAX_RECENT)
    expect(recent[0]).toBe('e10')
    expect(recent.filter((emoji) => emoji === 'e10')).toHaveLength(1)
  })

  it('reads nothing from a value that is not a list of texts', () => {
    window.localStorage.setItem('quaerentor.recent-emoji', '{"not":"a list"}')
    expect(readRecentEmoji()).toEqual([])

    window.localStorage.setItem('quaerentor.recent-emoji', 'not json')
    expect(readRecentEmoji()).toEqual([])

    window.localStorage.setItem('quaerentor.recent-emoji', '["🔥", 3, null, "🚀"]')
    expect(readRecentEmoji()).toEqual(['🔥', '🚀'])
  })

  it('keeps the skin tone, and reads none for a value that is no tone', () => {
    expect(readSkinTone()).toBe(0)

    rememberSkinTone(3)
    expect(readSkinTone()).toBe(3)

    window.localStorage.setItem('quaerentor.emoji-tone', '9')
    expect(readSkinTone()).toBe(0)
  })

  it('works, and forgets with the page, in a browser that keeps nothing', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    expect(readRecentEmoji()).toEqual([])
    expect(rememberEmoji('🔥')).toEqual(['🔥'])
    expect(readSkinTone()).toBe(0)
    expect(() => {
      rememberSkinTone(2)
    }).not.toThrow()
  })
})

describe('the list of emoji', () => {
  const groups: readonly EmojiGroup[] = [
    {
      key: 'people-body',
      name: 'People',
      emoji: [
        { emoji: '👍', name: 'thumbs up', words: '+1 like', tones: ['👍🏻', '👍🏼', '👍🏽', '👍🏾', '👍🏿'] },
        { emoji: '🔥', name: 'fire', words: 'flame', tones: [] }
      ]
    }
  ]
  const [thumbs, fire] = groups[0]?.emoji ?? []

  it('puts a skin tone on the emoji that has it, and leaves the others as they are', () => {
    expect(thumbs && withTone(thumbs, 4)).toBe('👍🏾')
    expect(thumbs && withTone(thumbs, 0)).toBe('👍')
    expect(fire && withTone(fire, 3)).toBe('🔥')
  })

  it('finds the entry of a character, also one with a skin tone, and none for a text that is no emoji of the list', () => {
    expect(entryOfCharacter(groups, '👍🏿')).toBe(thumbs)
    expect(entryOfCharacter(groups, '🔥')).toBe(fire)
    expect(entryOfCharacter(groups, 'abc')).toBeUndefined()
  })

  it('finds by every word, and by nothing for an empty query', () => {
    expect(searchEmoji(groups, 'thumbs like')).toEqual([thumbs])
    expect(searchEmoji(groups, 'thumbs flame')).toEqual([])
    expect(searchEmoji(groups, '   ')).toEqual([])
  })
})
