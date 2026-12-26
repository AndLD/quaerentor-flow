import { BOT_LANGUAGE, foreignLanguageOf, TEXT_LOOKS } from '../../src/index.js'

const inEnglish = (text: string): string | undefined => foreignLanguageOf(text, BOT_LANGUAGE.English)
const inRussian = (text: string): string | undefined => foreignLanguageOf(text, BOT_LANGUAGE.Russian)
const inUkrainian = (text: string): string | undefined => foreignLanguageOf(text, BOT_LANGUAGE.Ukrainian)

describe('the language a text of a post looks to be in', () => {
  it('tells Ukrainian, Russian and either of them in a bot that writes in English', () => {
    expect(inEnglish('📰 Події тижня {date}')).toBe(TEXT_LOOKS.Ukrainian)
    expect(inEnglish('📰 Головне за {date}')).toBe(TEXT_LOOKS.Cyrillic)
    expect(inEnglish('Новости за день: крым')).toBe(TEXT_LOOKS.Russian)
    expect(inEnglish('Новости дня')).toBe(TEXT_LOOKS.Cyrillic)
  })

  it('tells Russian and English in a bot that writes in Ukrainian', () => {
    expect(inUkrainian('Главные объявления')).toBe(TEXT_LOOKS.Russian)
    expect(inUkrainian('📰 Highlights of {date}')).toBe(TEXT_LOOKS.English)
    expect(inUkrainian('Daily digest')).toBe(TEXT_LOOKS.English)
  })

  it('says nothing of a text in the bot’s language, or of Cyrillic that both languages write', () => {
    expect(inEnglish('📰 Highlights of {date}')).toBeUndefined()
    expect(inUkrainian('📰 Головне за {date}')).toBeUndefined()
    expect(inUkrainian('Новости дня')).toBeUndefined()
  })

  it('says nothing of what tells nothing for sure: short texts, names, emoji, links and placeholders', () => {
    for (const text of [
      '',
      '⚠️',
      '{icon} {name}',
      'https://example.com/shche',
      '@Novyny_Kyiv #вибори',
      'example.com'
    ]) {
      expect(inEnglish(text)).toBeUndefined()
      expect(inUkrainian(text)).toBeUndefined()
    }
    expect(inEnglish('Да')).toBeUndefined()
    expect(inUkrainian('OK')).toBeUndefined()
    expect(inUkrainian('BBC News')).toBeUndefined()
  })

  it('takes a mixed text by what is more of it: a name of the other language is at home', () => {
    expect(inUkrainian('Курс долара від Monobank')).toBeUndefined()
    expect(inEnglish('The news of the Київ City Council')).toBeUndefined()
    expect(inEnglish('Новини тижня від BBC')).toBe(TEXT_LOOKS.Ukrainian)
  })

  it('tells Ukrainian by its own letters and English in a bot that writes in Russian (I-92)', () => {
    expect(inRussian('Головні новини дня, їх є багато')).toBe(TEXT_LOOKS.Ukrainian)
    expect(inRussian('Ґанок')).toBe(TEXT_LOOKS.Ukrainian)
    expect(inRussian('Daily digest')).toBe(TEXT_LOOKS.English)
    expect(inRussian('📰 Highlights of {date}')).toBe(TEXT_LOOKS.English)
  })

  it('says nothing of Russian in a Russian bot, of Cyrillic both languages write, or of a name', () => {
    expect(inRussian('Главные объявления: ёлка, съезд, эхо, мышь')).toBeUndefined()
    expect(inRussian('Новости дня')).toBeUndefined()
    expect(inRussian('Курс доллара от Monobank')).toBeUndefined()
    expect(inRussian('BBC News')).toBeUndefined()
    expect(inRussian('')).toBeUndefined()
  })

  it('leaves the check of a Ukrainian bot as it was: a text with Russian letters is Russian, Ukrainian letters are its own', () => {
    expect(inUkrainian('Главные объявления')).toBe(TEXT_LOOKS.Russian)
    expect(inUkrainian('Головні новини, їх є багато')).toBeUndefined()
  })
})

describe('the check of a bot in French, German or Polish before task 26.6 builds it (task 26.1)', () => {
  it.each([BOT_LANGUAGE.French, BOT_LANGUAGE.German, BOT_LANGUAGE.Polish])(
    'takes Cyrillic letters in a post in %s as foreign, and says nothing of Latin ones, which no letter tells from English',
    (language) => {
      expect(foreignLanguageOf('Головне за день', language)).toBe(TEXT_LOOKS.Cyrillic)
      expect(foreignLanguageOf('Новости дня: крым', language)).toBe(TEXT_LOOKS.Russian)
      expect(foreignLanguageOf('The news of the day', language)).toBeUndefined()
      expect(foreignLanguageOf('Les nouvelles du jour', language)).toBeUndefined()
    }
  )
})
