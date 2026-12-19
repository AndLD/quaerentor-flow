import { BOT_LANGUAGE, foreignLanguageOf, TEXT_LOOKS } from '../../src/index.js'

const inEnglish = (text: string): string | undefined => foreignLanguageOf(text, BOT_LANGUAGE.English)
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
})
