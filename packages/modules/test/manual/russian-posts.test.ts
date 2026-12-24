import { CheckPostLanguage } from '../../src/writing/application/language/check-post-language.js'
import { WritePost } from '../../src/writing/application/writing/write-post.js'
import { composeDigest } from '../../src/writing/domain/digest.js'
import { LanguageVerdict } from '../../src/writing/domain/language-verdict.js'
import { LANGUAGE_PACKS } from '../../src/writing/domain/language-pack.js'
import { forbiddenLettersOf, languageRulesOf } from '../../src/writing/domain/language-rules.js'
import type { PostTemplate } from '../../src/writing/domain/post-template.js'
import { GeminiLanguageModel } from '../../src/writing/infrastructure/gemini/gemini-language-model.js'
import { anItem } from '../support/writing/builders/item.js'

// The posts of a bot in Russian written and checked by the real model (I-92), for ten topics, each with news in Ukrainian, in English and in
// Russian, as the sources bring them. GEMINI_API_KEY (from .env.manual at the root) runs it; GEMINI_MODEL picks the model to compare. Each post
// is printed, to be read by a person and kept in the issue's log: nothing of the language of the check or of the summary is judged by a machine
// beyond the letters, which only a person's reading can.
const apiKey = process.env['GEMINI_API_KEY'] ?? ''
const model = process.env['GEMINI_MODEL'] ?? 'gemini-flash-lite-latest'
const apiUrl = 'https://generativelanguage.googleapis.com'

interface Topic {
  readonly name: string
  /** A title and a text in Ukrainian, one in English and one in Russian. */
  readonly news: readonly (readonly [string, string])[]
}

const TOPICS: readonly Topic[] = [
  {
    name: 'Скидки на детские велосипеды',
    news: [
      ['Знижки до 30 % на дитячі велосипеди в Києві', 'Магазини оголосили розпродаж до 31 грудня.'],
      ['Kids’ bicycles on sale in Kyiv', 'Shops cut prices by up to 30 % until 31 December.'],
      ['В Киеве начались скидки на детские велосипеды', 'Акция продлится до конца года.']
    ]
  },
  {
    name: 'Цены на квартиры',
    news: [
      ['Ціни на квартири в Одесі зросли на 4 %', 'За місяць середня ціна квадратного метра сягнула 1 450 доларів.'],
      ['Apartment prices in Odesa rise 4 %', 'The average price of a square metre reached 1,450 dollars.'],
      ['Цены на квартиры в Одессе выросли на 4 %', 'За месяц квадратный метр подорожал до 1 450 долларов.']
    ]
  },
  {
    name: 'Билеты на концерты',
    news: [
      ['Квитки на концерт гурту «Океан Ельзи» з’явилися в продажу', 'Виступ відбудеться 15 лютого у Львові.'],
      ['Tickets for a rock festival in London on sale', 'The festival runs on 20 and 21 June.'],
      ['Билеты на концерт в Варшаве поступили в продажу', 'Выступление состоится 3 марта.']
    ]
  },
  {
    name: 'Футбол',
    news: [
      ['Збірна України перемогла у відбірковому матчі', 'Рахунок 2:1, вирішальний гол забито на 88-й хвилині.'],
      ['Ukraine win a qualifier 2–1', 'The deciding goal came in the 88th minute.'],
      ['Сборная Украины выиграла отборочный матч', 'Счёт 2:1, победный гол забит на 88-й минуте.']
    ]
  },
  {
    name: 'Электромобили',
    news: [
      ['В Україні відкрили 40 нових зарядних станцій', 'Станції працюють уздовж траси Київ — Львів.'],
      ['A new electric car with a 700 km range is presented', 'Deliveries start in March.'],
      ['Продажи электромобилей выросли на 25 %', 'Лидером остался компактный кроссовер.']
    ]
  },
  {
    name: 'Отключения света',
    news: [
      ['У Харкові сьогодні не вимикатимуть світло', 'Графіки відключень на 24 грудня не діють.'],
      ['Power cuts return to two regions of the east', 'Outages are expected from 18:00 to 22:00.'],
      ['В Харькове отключения света не будут применяться', 'Графики на 24 декабря отменены.']
    ]
  },
  {
    name: 'Вакансии для начинающих программистов',
    news: [
      ['Українські IT-компанії відкрили 300 вакансій для початківців', 'Заявки приймають до 15 січня.'],
      ['Junior developer hiring up 12 % in Europe', 'Employers ask for Python and TypeScript.'],
      ['Компании открыли вакансии для начинающих программистов', 'Зарплата начинается от 1 200 долларов.']
    ]
  },
  {
    name: 'Курс доллара',
    news: [
      ['НБУ встановив офіційний курс долара на рівні 45,21 грн', 'Це на 12 копійок менше, ніж учора.'],
      ['The dollar steadies at 45.21 hryvnias', 'Banks buy it at 45.0 and sell at 45.6.'],
      ['Курс доллара в обменниках вырос до 45,6 грн', 'Банки покупают валюту по 45,0 грн.']
    ]
  },
  {
    name: 'Космические запуски',
    news: [
      ['SpaceX запустила 23 супутники Starlink', 'Запуск відбувся з мису Канаверал.'],
      ['A new heavy rocket completes its first flight', 'The first stage returned to the pad.'],
      ['Роскосмос и NASA обсудили график полётов на МКС', 'Следующий экипаж стартует в феврале.']
    ]
  },
  {
    name: 'Выставки и музеи',
    news: [
      ['У Києві відкрилася виставка сучасного українського мистецтва', 'Експозиція працює до 28 лютого.'],
      ['A museum of Kyiv extends its hours for the holidays', 'Open until 20:00 every day.'],
      ['В Киеве открылась выставка современного искусства', 'Вход бесплатный по воскресеньям.']
    ]
  }
]

const template: PostTemplate = {
  header: { text: 'Главное за {date}', style: 'bold' },
  summary: { text: 'Коротко:', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'underline' },
  item: { text: '{emoji} {title}: {summary}', style: 'plain', emoji: '▪️' }
}

const log = { info: () => undefined, warn: () => undefined }
const rules = languageRulesOf('ru', [])

// A run without the key skips the suite instead of failing
const describeWithKey = apiKey === '' ? describe.skip : describe

describeWithKey(`posts in Russian written by ${model}`, () => {
  const gemini = new GeminiLanguageModel({ apiKey, apiUrl, model })

  it.each(TOPICS.map((topic) => [topic.name, topic] as const))('%s', async (_name, { name, news }) => {
    const items = news.map(([title, summary], index) =>
      anItem({ id: `n${String(index)}`, title, summary, placement: { topicId: 'topic' } })
    )
    const digest = composeDigest(items, [{ id: 'topic', name, parts: [] }], 30)
    if (digest === undefined) throw new Error('the fixture makes a digest')

    const writing = await new WritePost(gemini, log, LANGUAGE_PACKS.ru).write(digest, template)
    const summary = 'summary' in writing ? writing.summary?.text : undefined
    const checked = await new CheckPostLanguage(gemini, rules, log).check('manual', digest.listed, template, {
      summary
    })

    // A post with nothing left is rejected, and says why; otherwise what is left and what is left out are shown
    expect(checked.verdict).toBe(LanguageVerdict.Passed)
    if (checked.verdict !== LanguageVerdict.Passed) return
    const shown = checked.items.flatMap(({ title, summary: text }) => [title, text])
    process.stdout.write(
      `${JSON.stringify({ topic: name, summary: checked.summary ?? summary, left: shown, leftOut: checked.leftOut })}\n`
    )
    for (const text of [...shown, ...(checked.summary === undefined ? [] : [checked.summary])]) {
      expect(forbiddenLettersOf(text, rules)).toEqual([])
    }
  })
})
