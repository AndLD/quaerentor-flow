import { BOT_LANGUAGE } from '../../src/bots/configuration-terms.js'
import { COMMON_WORDS, hasMarkerLetter, latinLanguageOf } from '../../src/bots/latin-language.js'

// The check of French, German, Polish and English by their common words and their marking letters (task 26.6). Titles of each, with and without a special letter.

describe('the language of a text in Latin letters, by its words and its letters (task 26.6)', () => {
  it.each([
    ['Le gouvernement annonce une nouvelle loi pour les familles'],
    ['Les prix des billets de train augmentent dans toute la France'],
    ["L'été sera chaud, selon les prévisions de Météo-France"],
    ['Où voir les meilleurs feux d’artifice après minuit']
  ])('is French: %s', (title) => {
    expect(latinLanguageOf(title)).toBe(BOT_LANGUAGE.French)
  })

  it.each([
    ['Der Zug nach Berlin ist nicht gefahren'],
    ['Die Regierung hat ein neues Gesetz beschlossen und nur wenig erklärt'],
    ['Preise für Bahntickets steigen, über Ostern noch mehr'],
    ['Wie die Städte auch im Winter grün bleiben']
  ])('is German: %s', (title) => {
    expect(latinLanguageOf(title)).toBe(BOT_LANGUAGE.German)
  })

  it.each([
    ['Sad mowi, ze jest tylko jeden powod'],
    ['Rząd ogłosił nowe przepisy dla rodzin'],
    ['Ceny biletów kolejowych rosną w całej Polsce'],
    ['Co się stanie, jeśli prąd zdrożeje jeszcze bardziej']
  ])('is Polish: %s', (title) => {
    expect(latinLanguageOf(title)).toBe(BOT_LANGUAGE.Polish)
  })

  it.each([
    ['The government says the new law is for families'],
    ['Prices of train tickets are up, and they will rise after Easter'],
    ['What the new rules mean for you and your family']
  ])('is English: %s', (title) => {
    expect(latinLanguageOf(title)).toBe(BOT_LANGUAGE.English)
  })

  it.each([
    ['Bridge opens in Kyiv'],
    ['Les prix a Paris'],
    ['Ceny biletow na pociagi'],
    ['Tesla Model Y 2026'],
    ['BBC News'],
    ['Café'],
    ['Zoë Kravitz'],
    ['Müller'],
    ['Škoda Octavia'],
    ['Apple Watch Series 10 — the best smartwatch'],
    ['La Liga and Le Mans news'],
    ['Mbappé und Dembélé fehlen'],
    ['Mbappé i Dembélé w Realu'],
    ['Mbappé, Dembélé to miss Real game'],
    ['Lech Poznań and Śląsk Wrocław match results'],
    ['Beyoncé and Céline Dion news'],
    ["L'Oréal and Lancôme news"],
    ['La Liga: Real gewinnt gegen Barça'],
    ['MIT hat research'],
    ['Información sobre la educación en Argentina'],
    ['Nyheter från Malmö och Göteborg'],
    ['Noticias sobre la energía solar'],
    ['Haberler: elektrikli arabalar'],
    ['']
  ])('says nothing of a text with too few signs, a name, or another language: %s', (text) => {
    expect(latinLanguageOf(text)).toBeUndefined()
  })

  it('says nothing of Cyrillic text, which no word of the lists is in', () => {
    expect(latinLanguageOf('Головні новини дня')).toBeUndefined()
    expect(latinLanguageOf('Главные новости дня the')).toBeUndefined()
  })

  it('goes to the language with more evidence in a mix, and says nothing where they are alike', () => {
    expect(latinLanguageOf('Black Friday : les meilleures offres de la semaine, the best deals')).toBe(
      BOT_LANGUAGE.French
    )
    expect(latinLanguageOf('Les prix und die Preise')).toBeUndefined()
    expect(latinLanguageOf('The prix: les prix')).toBeUndefined()
  })

  it('does not take a title of another language that a German or French text quotes for the language of the text (26.7)', () => {
    expect(latinLanguageOf('The Last of Us: Staffel 3')).toBeUndefined()
    expect(latinLanguageOf('The Last of Us: Staffel 3 startet am Freitag auf dem Sender')).toBe(BOT_LANGUAGE.German)
    expect(latinLanguageOf('Lord of the Rings : les prix de la série sont dans le catalogue')).toBe(BOT_LANGUAGE.French)
    // The connectors are a part of a name only between two names, over several of them, and not after a word in lower case
    expect(latinLanguageOf('Rise of the Machines and the Cyborgs')).toBeUndefined()
    expect(latinLanguageOf('The prices of the cars and the trains are new')).toBe(BOT_LANGUAGE.English)
    expect(latinLanguageOf('of Us')).toBeUndefined()
    // What is English by its own words stays English, with a title of names in it
    expect(latinLanguageOf('The Lord of the Rings opens in cinemas, the studio says')).toBe(BOT_LANGUAGE.English)
  })

  it('leaves out what says nothing of a language: a link, a channel, a hashtag, a placeholder and a domain', () => {
    expect(latinLanguageOf('https://le.example/und/jest {title} @les #und lemonde.fr')).toBeUndefined()
  })

  it('holds no word on the list of two languages', () => {
    const languages = Object.keys(COMMON_WORDS) as (keyof typeof COMMON_WORDS)[]
    const twice = [...new Set(languages.flatMap((language) => [...COMMON_WORDS[language]]))].filter(
      (word) => languages.filter((language) => COMMON_WORDS[language].has(word)).length > 1
    )
    expect(twice).toEqual([])
  })

  it('knows the letters that mark French, German and Polish', () => {
    expect([
      hasMarkerLetter('Würzburg'),
      hasMarkerLetter('Łódź'),
      hasMarkerLetter('Hôtel'),
      hasMarkerLetter('Plain')
    ]).toEqual([true, true, true, false])
  })
})
