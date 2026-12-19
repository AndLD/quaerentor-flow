import { BOT_LANGUAGE } from '@quaerentor/contracts'
import { LANGUAGE_PACKS } from '../../../../src/writing/domain/language-pack.js'
import { forbiddenLettersOf, languageRulesOf } from '../../../../src/writing/domain/language-rules.js'

const ukrainian = languageRulesOf(BOT_LANGUAGE.Ukrainian, [])
const english = languageRulesOf(BOT_LANGUAGE.English, [])

describe('forbiddenLettersOf', () => {
  it('finds none in a Ukrainian text with Latin names and the letters ї, є, ґ, ь', () => {
    expect(forbiddenLettersOf("Ґрунт, їжа, сім'я, F-16 і NATO — усе є", ukrainian)).toEqual([])
  })

  it('finds each forbidden letter once, in lower case, in order of appearance', () => {
    expect(forbiddenLettersOf('Объявлена ЭВАКУАЦИЯ, ещё ёлка и мы', ukrainian)).toEqual(['ъ', 'э', 'ё', 'ы'])
  })

  it('finds every Cyrillic letter in an English text, and none in one with accents and signs', () => {
    expect(forbiddenLettersOf('Café — 45 € in Київ', english)).toEqual(['к', 'и', 'ї', 'в'])
    expect(forbiddenLettersOf('Café, naïve: 45 € & £', english)).toEqual([])
  })
})

describe('languageRulesOf', () => {
  it("gives a bot's notes on the language to Ukrainian alone, as the cabinet takes them", () => {
    expect(languageRulesOf(BOT_LANGUAGE.Ukrainian, ['Note'])).toEqual({
      pack: LANGUAGE_PACKS.uk,
      notes: ['Note']
    })
    expect(languageRulesOf(BOT_LANGUAGE.English, ['Note'])).toEqual({ pack: LANGUAGE_PACKS.en, notes: [] })
  })
})
