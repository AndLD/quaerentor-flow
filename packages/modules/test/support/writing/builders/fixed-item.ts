import {
  type ApiFixedItemSettings,
  FieldType,
  type FilledFixedItem,
  FixedItemKind,
  type SearchFixedItemSettings
} from '../../../../src/writing/domain/fixed-item.js'
import { HighlightKind } from '../../../../src/writing/domain/post-writing.js'

/** A filled fixed item of the economy topic, the NBU's rates by default. */
export function aFilledFixedItem(overrides: Partial<FilledFixedItem> = {}): FilledFixedItem {
  return {
    id: 'nbu-rates',
    topicId: 'economy',
    position: 1,
    subject: ['офіційний курс гривні НБУ'],
    emoji: '💵',
    text: [
      { text: 'НБУ: долар — ' },
      { text: '45,21', kind: HighlightKind.Number },
      { text: ' грн, євро — ' },
      { text: '49,11', kind: HighlightKind.Number },
      { text: ' грн' }
    ],
    link: 'https://bank.gov.ua/ua/markets/exchangerates?date=04.12.2026&period=daily',
    label: 'НБУ',
    ...overrides
  }
}

/** The NBU's rates as the shipped topics file describes them, its two requests pointed at `base`. */
export function anApiFixedItem(
  base = 'https://bank.gov.ua',
  overrides: Partial<ApiFixedItemSettings> = {}
): ApiFixedItemSettings {
  const field = (name: string, request: string): ApiFixedItemSettings['fields'][number] => ({
    name,
    request,
    path: '$[0].rate',
    type: FieldType.Number,
    min: 10,
    max: 1000,
    decimals: 2,
    decimalComma: true,
    highlight: HighlightKind.Number
  })
  return {
    kind: FixedItemKind.Api,
    id: 'nbu-rates',
    topicId: 'economy',
    position: 1,
    emoji: '💵',
    text: 'НБУ: долар — {USD} грн, євро — {EUR} грн',
    subject: ['офіційний курс гривні НБУ'],
    link: 'https://bank.gov.ua/ua/markets/exchangerates?date={date:dd.MM.yyyy}&period=daily',
    label: 'НБУ',
    requests: [
      {
        id: 'usd',
        method: 'GET',
        url: `${base}/NBUStatService/v1/statdirectory/exchange?valcode=USD&date={date:yyyyMMdd}&json`,
        query: {},
        headers: {},
        secretHeaders: []
      },
      {
        id: 'eur',
        method: 'GET',
        url: `${base}/NBUStatService/v1/statdirectory/exchange?valcode=EUR&date={date:yyyyMMdd}&json`,
        query: {},
        headers: {},
        secretHeaders: []
      }
    ],
    fields: [field('USD', 'usd'), field('EUR', 'eur')],
    ...overrides
  }
}

/** The General Staff's daily figure of the enemy's losses, filled from a search of every enabled source (task 8.7). */
export function aSearchFixedItem(overrides: Partial<SearchFixedItemSettings> = {}): SearchFixedItemSettings {
  return {
    kind: FixedItemKind.Search,
    id: 'enemy-losses',
    topicId: 'armed-forces',
    position: 1,
    emoji: '💀',
    text: 'Втрати ворога за добу: {personnel} осіб',
    subject: ['втрати ворога', 'Генштаб'],
    query: 'Генштаб втрати ворога за добу',
    description: 'the daily figure of the enemy’s losses in personnel that the General Staff of Ukraine published',
    sources: [],
    lookBackHours: 24,
    fields: [
      {
        name: 'personnel',
        description: 'the enemy’s losses in personnel over the last day',
        type: FieldType.Number,
        min: 0,
        max: 10000,
        decimalComma: false,
        highlight: HighlightKind.Number
      }
    ],
    ...overrides
  }
}
