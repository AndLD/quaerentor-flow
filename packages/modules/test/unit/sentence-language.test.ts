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

  it.each([
    ['wiadomości o energii słonecznej', 'pl'],
    ['rząd ogłosił nowe przepisy dla rodzin', 'pl'],
    ['actualités sur le vélo', 'fr'],
    ['les prix des billets de train dans le pays', 'fr'],
    ['die Preise für Bahntickets und der Zug nach Berlin', 'de'],
    ['Nachrichten über die Regierung und den Wald nicht', 'de']
  ])('is French, German or Polish where its words and letters say it (task 26.6): %s', (sentence, language) => {
    expect(sentenceLanguageOf(sentence)).toBe(language)
  })

  it.each([
    ['noticias sobre energía solar'],
    ['haberler: elektrikli arabalar şimdi'],
    ['zprávy o počasí v Praze'],
    ['información sobre la educación']
  ])(
    'is another language for a Latin text with a letter beyond ASCII that French, German and Polish lack: %s',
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
    ['wiadomosci o rowerach'],
    ['Neuigkeiten über Elektroautos'],
    ['news from Paris'],
    ['La Liga and Le Mans news'],
    ['Beyoncé and Céline Dion news']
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
