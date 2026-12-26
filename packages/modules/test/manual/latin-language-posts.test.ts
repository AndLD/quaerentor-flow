import { BOT_LANGUAGE, latinLanguageOf, setPreviewLanguages } from '@quaerentor/contracts'
import { ideaAnswerSchema, ideaRules } from '../../src/bot-ideas/application/idea-rules.js'
import { outcomeOf } from '../../src/bot-ideas/application/make-bot-idea.js'
import { CheckPostLanguage } from '../../src/writing/application/language/check-post-language.js'
import { WritePost } from '../../src/writing/application/writing/write-post.js'
import { composeDigest } from '../../src/writing/domain/digest.js'
import { LANGUAGE_PACKS } from '../../src/writing/domain/language-pack.js'
import { forbiddenLettersOf, languageRulesOf } from '../../src/writing/domain/language-rules.js'
import { LanguageVerdict } from '../../src/writing/domain/language-verdict.js'
import type { PostTemplate } from '../../src/writing/domain/post-template.js'
import { GeminiLanguageModel } from '../../src/writing/infrastructure/gemini/gemini-language-model.js'
import { anItem } from '../support/writing/builders/item.js'

// The posts of a bot in French, in German and in Polish written and checked by the real model (task 26.6), for ten topics, each with news in Ukrainian, in English and
// in the language itself, as the sources bring them; and the bots proposed for sentences in them. GEMINI_API_KEY (from .env.manual at the root) runs it; GEMINI_MODEL picks
// the model to compare. Each post and each proposal is printed, to be read by a person who reads the language and kept in the task's log: only the letters and the
// language the common words tell are judged by a machine.
const apiKey = process.env['GEMINI_API_KEY'] ?? ''
const model = process.env['GEMINI_MODEL'] ?? 'gemini-flash-lite-latest'
const apiUrl = 'https://generativelanguage.googleapis.com'

type News = readonly [title: string, text: string]

const LANGUAGES = [BOT_LANGUAGE.French, BOT_LANGUAGE.German, BOT_LANGUAGE.Polish] as const
type Written = (typeof LANGUAGES)[number]

/** The news that every language gets: one in Ukrainian and one in English. */
const SHARED: readonly (readonly [News, News])[] = [
  [
    ['Знижки до 30 % на дитячі велосипеди в Києві', 'Магазини оголосили розпродаж до 31 грудня.'],
    ['Kids’ bicycles on sale in Kyiv', 'Shops cut prices by up to 30 % until 31 December.']
  ],
  [
    ['Ціни на квартири в Одесі зросли на 4 %', 'За місяць середня ціна квадратного метра сягнула 1 450 доларів.'],
    ['Apartment prices in Odesa rise 4 %', 'The average price of a square metre reached 1,450 dollars.']
  ],
  [
    ['Квитки на концерт гурту «Океан Ельзи» з’явилися в продажу', 'Виступ відбудеться 15 лютого у Львові.'],
    ['Tickets for a rock festival in London on sale', 'The festival runs on 20 and 21 June.']
  ],
  [
    ['Збірна України перемогла у відбірковому матчі', 'Рахунок 2:1, вирішальний гол забито на 88-й хвилині.'],
    ['Ukraine win a qualifier 2–1', 'The deciding goal came in the 88th minute.']
  ],
  [
    ['В Україні відкрили 40 нових зарядних станцій', 'Станції працюють уздовж траси Київ — Львів.'],
    ['A new electric car with a 700 km range is presented', 'Deliveries start in March.']
  ],
  [
    ['У Харкові сьогодні не вимикатимуть світло', 'Графіки відключень на 24 грудня не діють.'],
    ['Power cuts return to two regions of the east', 'Outages are expected from 18:00 to 22:00.']
  ],
  [
    ['Українські IT-компанії відкрили 300 вакансій для початківців', 'Заявки приймають до 15 січня.'],
    ['Junior developer hiring up 12 % in Europe', 'Employers ask for Python and TypeScript.']
  ],
  [
    ['НБУ встановив офіційний курс долара на рівні 45,21 грн', 'Це на 12 копійок менше, ніж учора.'],
    ['The dollar steadies at 45.21 hryvnias', 'Banks buy it at 45.0 and sell at 45.6.']
  ],
  [
    ['SpaceX запустила 23 супутники Starlink', 'Запуск відбувся з мису Канаверал.'],
    ['A new heavy rocket completes its first flight', 'The first stage returned to the pad.']
  ],
  [
    ['У Києві відкрилася виставка сучасного українського мистецтва', 'Експозиція працює до 28 лютого.'],
    ['A museum of Kyiv extends its hours for the holidays', 'Open until 20:00 every day.']
  ]
]

const NAMES: Readonly<Record<Written, readonly string[]>> = {
  fr: [
    'Vélos pour enfants',
    'Prix des appartements',
    'Billets de concert',
    'Football',
    'Voitures électriques',
    'Coupures de courant',
    'Emplois pour débutants',
    'Cours du dollar',
    'Lancements spatiaux',
    'Expositions et musées'
  ],
  de: [
    'Kinderfahrräder',
    'Wohnungspreise',
    'Konzertkarten',
    'Fußball',
    'Elektroautos',
    'Stromausfälle',
    'Jobs für Einsteiger',
    'Dollarkurs',
    'Raumfahrtstarts',
    'Ausstellungen und Museen'
  ],
  pl: [
    'Rowery dziecięce',
    'Ceny mieszkań',
    'Bilety na koncerty',
    'Piłka nożna',
    'Samochody elektryczne',
    'Przerwy w dostawie prądu',
    'Praca dla początkujących',
    'Kurs dolara',
    'Starty rakiet',
    'Wystawy i muzea'
  ]
}

/** The news of each topic in the language itself. */
const OWN: Readonly<Record<Written, readonly News[]>> = {
  fr: [
    [
      'Des vélos pour enfants jusqu’à 30 % moins chers à Paris',
      'Les magasins soldent leurs stocks jusqu’au 31 décembre.'
    ],
    ['Les prix des appartements ont augmenté de 4 % à Lyon', 'Le mètre carré atteint 4 800 euros.'],
    ['Les billets du concert du 15 février sont en vente', 'Le spectacle aura lieu à Lille.'],
    ['L’équipe de France l’emporte 2-1 en match de qualification', 'Le but décisif est tombé à la 88e minute.'],
    ['40 nouvelles bornes de recharge ouvertes sur l’autoroute du Sud', 'Elles sont accessibles jour et nuit.'],
    ['Des coupures de courant sont prévues demain en Bretagne', 'Elles dureront de 18 h à 22 h.'],
    ['300 offres d’emploi pour jeunes développeurs', 'Les candidatures sont ouvertes jusqu’au 15 janvier.'],
    ['L’euro gagne 0,4 % face au dollar', 'La monnaie unique s’échange à 1,09 dollar.'],
    ['Une fusée européenne a mis 23 satellites en orbite', 'Le lancement a eu lieu depuis la Guyane.'],
    ['Une exposition d’art contemporain ouvre ses portes à Paris', 'Elle reste visible jusqu’au 28 février.']
  ],
  de: [
    ['Kinderfahrräder in Berlin bis zu 30 % günstiger', 'Die Geschäfte räumen ihre Lager bis zum 31. Dezember.'],
    ['Wohnungspreise in München um 4 % gestiegen', 'Der Quadratmeter kostet jetzt 8 900 Euro.'],
    ['Karten für das Konzert am 15. Februar sind im Verkauf', 'Die Show findet in Hamburg statt.'],
    ['Deutschland gewinnt das Qualifikationsspiel mit 2:1', 'Das entscheidende Tor fiel in der 88. Minute.'],
    ['40 neue Ladesäulen an der A7 eröffnet', 'Sie sind rund um die Uhr zugänglich.'],
    ['Morgen sind Stromausfälle in Sachsen geplant', 'Sie dauern von 18 bis 22 Uhr.'],
    ['300 Stellen für Berufseinsteiger in der IT', 'Bewerbungen sind bis zum 15. Januar möglich.'],
    ['Der Euro legt gegenüber dem Dollar um 0,4 % zu', 'Die Gemeinschaftswährung kostet 1,09 Dollar.'],
    ['Eine europäische Rakete bringt 23 Satelliten in die Umlaufbahn', 'Der Start erfolgte in Französisch-Guayana.'],
    ['Eine Ausstellung zeitgenössischer Kunst eröffnet in Köln', 'Sie ist bis zum 28. Februar zu sehen.']
  ],
  pl: [
    ['Rowery dziecięce w Warszawie tańsze nawet o 30 %', 'Sklepy wyprzedają zapasy do 31 grudnia.'],
    ['Ceny mieszkań we Wrocławiu wzrosły o 4 %', 'Metr kwadratowy kosztuje już 12 500 złotych.'],
    ['Bilety na koncert 15 lutego trafiły do sprzedaży', 'Występ odbędzie się w Krakowie.'],
    ['Reprezentacja Polski wygrała mecz eliminacyjny 2:1', 'Decydujący gol padł w 88. minucie.'],
    ['Otwarto 40 nowych stacji ładowania przy autostradzie A2', 'Działają całą dobę.'],
    ['Jutro przerwy w dostawie prądu na Podlasiu', 'Potrwają od 18 do 22.'],
    ['300 ofert pracy dla początkujących programistów', 'Zgłoszenia przyjmowane są do 15 stycznia.'],
    ['Złoty umocnił się wobec dolara o 0,4 %', 'Dolar kosztuje 4,02 zł.'],
    ['Europejska rakieta wyniosła na orbitę 23 satelity', 'Start odbył się z Gujany Francuskiej.'],
    ['W Gdańsku otwarto wystawę sztuki współczesnej', 'Można ją zobaczyć do 28 lutego.']
  ]
}

const SENTENCES: Readonly<Record<Written, readonly string[]>> = {
  fr: [
    'les prix des billets de train dans le pays',
    'actualités sur les voitures électriques',
    'offres d’emploi pour les jeunes à Paris'
  ],
  de: [
    'die Preise für Bahntickets und der Zug nach Berlin',
    'Nachrichten über Elektroautos',
    'Stellenangebote für Berufseinsteiger in Hamburg'
  ],
  pl: [
    'wiadomości o energii słonecznej',
    'ceny mieszkań w Krakowie',
    'oferty pracy dla programistów, które są w Polsce'
  ]
}

const template: PostTemplate = {
  header: { text: '{date}', style: 'bold' },
  summary: { text: '⚠️', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'underline' },
  item: { text: '{emoji} {title}: {summary}', style: 'plain', emoji: '▪️' }
}

const log = { info: () => undefined, warn: () => undefined }

// A run without the key skips the suite instead of failing
const describeWithKey = apiKey === '' ? describe.skip : describe

describeWithKey.each(LANGUAGES)(`posts in %s written by ${model}`, (language) => {
  const gemini = new GeminiLanguageModel({ apiKey, apiUrl, model })
  const rules = languageRulesOf(language, [])

  it.each(SHARED.map((shared, index) => [NAMES[language][index] ?? '', shared, OWN[language][index]] as const))(
    '%s',
    async (name, [ukrainian, english], own) => {
      const items = [ukrainian, english, ...(own === undefined ? [] : [own])].map(([title, summary], index) =>
        anItem({ id: `n${String(index)}`, title, summary, placement: { topicId: 'topic' } })
      )
      const digest = composeDigest(items, [{ id: 'topic', name, parts: [] }], 30)
      if (digest === undefined) throw new Error('the fixture makes a digest')

      const writing = await new WritePost(gemini, log, LANGUAGE_PACKS[language]).write(digest, template)
      const summary = 'summary' in writing ? writing.summary?.text : undefined
      const checked = await new CheckPostLanguage(gemini, rules, log).check('manual', digest.listed, template, {
        summary
      })

      expect(checked.verdict).toBe(LanguageVerdict.Passed)
      if (checked.verdict !== LanguageVerdict.Passed) return
      const shown = checked.items.flatMap(({ title, summary: text }) => [title, text])
      const everything = [...shown, ...(checked.summary === undefined ? [] : [checked.summary])]
      // What the common words and the letters say of each text beside what the model made of it: a person reads both
      const looks = everything.map((text) => latinLanguageOf(text) ?? '-')
      process.stdout.write(
        `${JSON.stringify({ language, topic: name, summary: checked.summary ?? summary, left: shown, leftOut: checked.leftOut, looks })}\n`
      )
      for (const text of everything) expect(forbiddenLettersOf(text, rules)).toEqual([])
    }
  )

  describe('bots proposed for sentences', () => {
    beforeAll(() => {
      setPreviewLanguages(true)
    })
    afterAll(() => {
      setPreviewLanguages(false)
    })

    it.each(SENTENCES[language].map((sentence) => [sentence] as const))('%s', async (sentence) => {
      const answer = await gemini.generateStructured({
        instruction: ideaRules(1, undefined),
        input: JSON.stringify({ sentence }),
        answer: ideaAnswerSchema
      })
      const outcome = outcomeOf(answer, { language: undefined, maxTopics: 1, sentence })
      process.stdout.write(`${JSON.stringify({ language, sentence, answered: answer.sentenceLanguage, outcome })}\n`)
      expect(outcome).toMatchObject({ state: 'ready', proposal: { language } })
    })
  })
})
