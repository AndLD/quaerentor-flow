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

describe('the letters of a Russian bot (I-92)', () => {
  const russian = languageRulesOf(BOT_LANGUAGE.Russian, [])

  it('takes the letters only Ukrainian has as the sign, and the letters of Russian as its own', () => {
    expect(forbiddenLettersOf('Київ, їжак, ґанок, є, ціна', russian)).toEqual(['ї', 'ґ', 'є', 'і'])
    expect(forbiddenLettersOf('Объявление: ёлка, съезд, эхо, мышь', russian)).toEqual([])
  })

  it('leaves a Ukrainian bot as it was: the letters only Russian has are the sign', () => {
    expect(forbiddenLettersOf('Київ, їжак', ukrainian)).toEqual([])
    expect(forbiddenLettersOf('ёлка', ukrainian)).toEqual(['ё'])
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

  it('takes them for Russian too, whose check is like that of Ukrainian (I-92)', () => {
    expect(languageRulesOf(BOT_LANGUAGE.Russian, ['Note'])).toEqual({ pack: LANGUAGE_PACKS.ru, notes: ['Note'] })
  })
})
