import { sentenceLanguageOf } from '../../src/bot-ideas/application/sentence-language.js'

describe('the language of a sentence, by its letters', () => {
  it.each([
    ['новости о новых электростанциях'],
    ['что нового в мире электромобилей'],
    ['курс доллара и цены на нефть'],
    ['последние новости о Tesla']
  ])('is Russian for Russian, a language of a bot since I-92: %s', (sentence) => {
    expect(sentenceLanguageOf(sentence)).toBe('ru')
  })

  it.each([
    ['новини про нові електростанції'],
    ['що нового у світі електромобілів'],
    ['м’ясо та молоко ціни'],
    ["об'єкти енергетики"],
    ['новини про Tesla та SpaceX']
  ])('is Ukrainian for Ukrainian: %s', (sentence) => {
    expect(sentenceLanguageOf(sentence)).toBe('uk')
  })

  it.each([['wiadomości o energii słonecznej'], ['Neuigkeiten über Elektroautos'], ['actualités sur le vélo']])(
    'is another language for a Latin text with letters beyond ASCII: %s',
    (sentence) => {
      expect(sentenceLanguageOf(sentence)).toBe('other')
    }
  )

  it.each([
    ['new power plants in Europe'],
    ['  '],
    ['2026 !!!'],
    ['новини про погоду'],
    ['новости про погоду в Москве'],
    ['wiadomosci o rowerach']
  ])('is left to the model where the letters do not say: %s', (sentence) => {
    expect(sentenceLanguageOf(sentence)).toBeUndefined()
  })

  it('is another language for a sentence that holds the letters of both Russian and Ukrainian', () => {
    expect(sentenceLanguageOf('новини про электростанції')).toBe('other')
  })

  it('reads the script that most of the letters are in', () => {
    expect(sentenceLanguageOf('Tesla Model Y новости')).toBeUndefined()
    expect(sentenceLanguageOf('Tesla і новини про ціни')).toBe('uk')
  })
})
