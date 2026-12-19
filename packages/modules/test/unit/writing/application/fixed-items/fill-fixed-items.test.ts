import { LANGUAGE_PACKS } from '../../../../../src/writing/domain/language-pack.js'
import type { Logger, ItemCandidate } from '@quaerentor/kernel'
import {
  DATA_REQUEST_REFUSAL,
  DataRequestRefused,
  type DataRequestSpec,
  SearchFailed
} from '../../../../../src/search/index.js'
import {
  FillFixedItems,
  type FixedItemHeaders,
  type FixedItemRequests,
  type FixedItemsOfBot,
  type FixedItemSearch
} from '../../../../../src/writing/application/fixed-items/fill-fixed-items.js'
import { LanguageModelFailed } from '../../../../../src/writing/application/language-model-failed.js'
import { FieldType } from '../../../../../src/writing/domain/fixed-item.js'
import { anApiFixedItem, aSearchFixedItem } from '../../../../support/writing/builders/fixed-item.js'
import { MemoryFixedItemRecords } from '../../../../support/writing/fakes/memory-fixed-item-records.js'
import { FakeLanguageModel } from '../../../../support/writing/fakes/fake-language-model.js'

const log: Logger = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

/** Answers each address by the first key it starts with, and records the requests. */
class ScriptedRequests implements FixedItemRequests {
  readonly sent: DataRequestSpec[] = []
  constructor(private readonly answers: Record<string, string | Error>) {}

  fetch(spec: DataRequestSpec): Promise<{ body: string }> {
    this.sent.push(spec)
    const key = Object.keys(this.answers).find((prefix) => spec.url.startsWith(prefix))
    const answer = key === undefined ? new Error(`no answer for ${spec.url}`) : this.answers[key]
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve({ body: answer as string })
  }

  textAt(html: string, selector: string): string | undefined {
    return selector === 'b' ? /<b>([^<]*)<\/b>/.exec(html)?.[1] : undefined
  }
}

const headers = (values: Record<string, string>): FixedItemHeaders => ({
  headerOf: (_botId, itemId, requestId, header) => Promise.resolve(values[`${itemId}/${requestId}/${header}`] ?? null)
})

const noSearch = (): Promise<FixedItemSearch> => Promise.reject(new Error('no search expected'))

/** 2026-12-12 is a Saturday in Kyiv; at 03:30 UTC it is still Friday in New York. */
const at = new Date('2026-12-12T03:30:00Z')
const bot = (overrides: Partial<FixedItemsOfBot> = {}): FixedItemsOfBot => ({
  runId: 'run-1',
  botId: 'bot-1',
  at,
  timeZone: 'Europe/Kyiv',
  language: LANGUAGE_PACKS.uk,
  search: noSearch,
  ...overrides
})

const rates = '[{"rate": 41.4567}]'

describe('the filling of the fixed items in the writing stage', () => {
  it('fills an API item from its requests, each sent once with the date of the bot and its secret header opened', async () => {
    const requests = new ScriptedRequests({ 'https://api.test/': rates })
    const item = anApiFixedItem('https://api.test', {
      requests: [
        {
          id: 'usd',
          method: 'GET',
          url: 'https://api.test/rates/{date:yyyyMMdd}',
          query: { on: '{date:dd.MM.yyyy}' },
          headers: { accept: 'x' },
          secretHeaders: ['X-Key']
        },
        {
          id: 'eur',
          method: 'POST',
          url: 'https://api.test/eur',
          query: {},
          body: { on: '{date:yyyy-MM-dd}' },
          headers: {},
          secretHeaders: []
        }
      ]
    })
    const filled = await new FillFixedItems(
      requests,
      headers({ 'nbu-rates/usd/X-Key': 'k-1' }),
      new FakeLanguageModel(),
      new MemoryFixedItemRecords(),
      log
    ).fill([item], bot({ timeZone: 'America/New_York' }))
    expect(filled.failed).toEqual([])
    expect(filled.filled[0]).toMatchObject({
      id: 'nbu-rates',
      link: expect.stringContaining('date=11.12.2026') as string
    })
    expect(filled.filled[0]?.text.map((segment) => segment.text).join('')).toBe(
      'НБУ: долар — 41,46 грн, євро — 41,46 грн'
    )
    expect([...requests.sent].sort((a, b) => b.url.localeCompare(a.url))).toEqual([
      { method: 'GET', url: 'https://api.test/rates/20261211?on=11.12.2026', headers: { accept: 'x', 'X-Key': 'k-1' } },
      { method: 'POST', url: 'https://api.test/eur', headers: {}, body: { on: '2026-12-11' } }
    ])
  })

  it('reads a field by the selector of a page', async () => {
    const item = anApiFixedItem('https://shop.test', {
      text: 'Ціна: {price}',
      requests: [
        { id: 'page', method: 'GET', url: 'https://shop.test/item', query: {}, headers: {}, secretHeaders: [] }
      ],
      fields: [{ name: 'price', request: 'page', selector: 'b', type: FieldType.Text }]
    })
    const filled = await new FillFixedItems(
      new ScriptedRequests({ 'https://shop.test/': '<p><b>1299 грн</b></p>' }),
      headers({}),
      new FakeLanguageModel(),
      new MemoryFixedItemRecords(),
      log
    ).fill([item], bot())
    expect(filled.filled[0]?.text.map((segment) => segment.text).join('')).toBe('Ціна: 1299 грн')
  })

  it('leaves an item out, with its reason, when a guard refuses it, its key is not set, its answer is not JSON or has no value', async () => {
    const refused = new DataRequestRefused(DATA_REQUEST_REFUSAL.ForbiddenAddress, 'api.test')
    const fill = (answer: string | Error, item = anApiFixedItem('https://api.test')): Promise<unknown> =>
      new FillFixedItems(
        new ScriptedRequests({ 'https://api.test/': answer }),
        headers({}),
        new FakeLanguageModel(),
        new MemoryFixedItemRecords(),
        log
      )
        .fill([item], bot())
        .then((outcome) => outcome.failed.map((failure) => failure.reason))
    await expect(fill(refused)).resolves.toEqual(['a guard refused the request to api.test: forbidden-address'])
    await expect(fill('<html>')).resolves.toEqual(['the answer of "usd" is not JSON'])
    await expect(fill('[]')).resolves.toEqual(['the answer of "usd" has nothing at $[0].rate for {USD}'])
    const keyed = anApiFixedItem('https://api.test', {
      requests: [
        { id: 'usd', method: 'GET', url: 'https://api.test/x', query: {}, headers: {}, secretHeaders: ['x-key'] }
      ],
      fields: [{ name: 'USD', request: 'usd', path: '$[0].rate', type: FieldType.Number, decimalComma: false }],
      text: '{USD}'
    })
    await expect(fill(rates, keyed)).resolves.toEqual(['the key of the header x-key of "usd" is not set'])
  })

  it('reads the whole answer when a field has no path, and leaves an item out when its selector or its model finds nothing', async () => {
    const whole = anApiFixedItem('https://api.test', {
      emoji: undefined,
      text: '{word}',
      requests: [{ id: 'main', method: 'GET', url: 'https://api.test/w', query: {}, headers: {}, secretHeaders: [] }],
      fields: [{ name: 'word', request: 'main', type: FieldType.Text }]
    })
    const requests = new ScriptedRequests({ 'https://api.test/': '"слово"', 'https://shop.test/': '<p>none</p>' })
    const fill = new FillFixedItems(
      requests,
      headers({}),
      new FakeLanguageModel().reply({ failure: new LanguageModelFailed('no usable answer') }),
      new MemoryFixedItemRecords(),
      log
    )
    const missing = anApiFixedItem('https://shop.test', {
      id: 'price',
      text: '{price}',
      requests: [{ id: 'page', method: 'GET', url: 'https://shop.test/x', query: {}, headers: {}, secretHeaders: [] }],
      fields: [{ name: 'price', request: 'page', selector: 'b', type: FieldType.Text }]
    })
    const unknown = {
      ...missing,
      id: 'unknown',
      fields: [{ name: 'price', request: 'none', path: '$', type: FieldType.Text }]
    }
    const search = (): Promise<FixedItemSearch> =>
      Promise.resolve({
        search: () =>
          Promise.resolve([{ title: 't', link: 'l', source: 's', summary: '', publishedAt: at, foundBy: [] }])
      })
    const outcome = await fill.fill([whole, missing, unknown, aSearchFixedItem()], bot({ search }))
    expect(
      outcome.filled.map((item) => [item.id, item.emoji, item.text.map((segment) => segment.text).join('')])
    ).toEqual([[whole.id, undefined, 'слово']])
    expect(outcome.failed).toEqual([
      { itemId: 'price', reason: 'the answer of "page" has nothing at b for {price}' },
      { itemId: 'unknown', reason: 'the answer of "none" is not JSON' },
      { itemId: 'enemy-losses', reason: 'the language model failed: no usable answer' }
    ])
  })

  it('fails the stage on an error that is not the item own, such as the store', async () => {
    const broken = new FillFixedItems(
      new ScriptedRequests({ 'https://api.test/': new Error('the store is down') }),
      headers({}),
      new FakeLanguageModel(),
      new MemoryFixedItemRecords(),
      log
    )
    await expect(broken.fill([anApiFixedItem('https://api.test')], bot())).rejects.toThrow('the store is down')
  })

  it('fills a search item from the result the model chose, and skips an item not due on the day in the bot time zone', async () => {
    const found: ItemCandidate = {
      title: 'Генштаб: втрати ворога',
      link: 'https://news.test/losses',
      source: 'Укрінформ',
      summary: 'За добу 1230 осіб',
      publishedAt: new Date('2026-12-12T02:00:00Z'),
      foundBy: ['tavily']
    }
    const asked: unknown[] = []
    const search: FixedItemSearch = {
      search: (query, window, terms, sources) => {
        asked.push({ query, from: window.from.toISOString(), terms, sources })
        return Promise.resolve([found])
      }
    }
    let made = 0
    const model = new FakeLanguageModel().reply({ answer: { ref: 'r1', values: { personnel: '1230' } } })
    const onFriday = aSearchFixedItem({ id: 'friday', weekdays: ['fri'] })
    const filled = await new FillFixedItems(
      new ScriptedRequests({}),
      headers({}),
      model,
      new MemoryFixedItemRecords(),
      log
    ).fill(
      [aSearchFixedItem(), onFriday],
      bot({
        search: () => {
          made += 1
          return Promise.resolve(search)
        }
      })
    )
    expect(filled.filled).toHaveLength(1)
    expect(filled.filled[0]).toMatchObject({ id: 'enemy-losses', link: found.link, label: 'Укрінформ' })
    expect(asked).toEqual([
      {
        query: aSearchFixedItem().query,
        from: '2026-12-11T03:30:00.000Z',
        terms: aSearchFixedItem().subject,
        sources: []
      }
    ])
    expect(made).toBe(1)
  })

  it('leaves a search item out when the sources cannot search or the model finds nothing', async () => {
    const failing = (): Promise<FixedItemSearch> =>
      Promise.reject(new SearchFailed("the bot's user has no key of Tavily"))
    const none = (): FillFixedItems =>
      new FillFixedItems(
        new ScriptedRequests({}),
        headers({}),
        new FakeLanguageModel(),
        new MemoryFixedItemRecords(),
        log
      )
    expect((await none().fill([aSearchFixedItem()], bot({ search: failing }))).failed).toEqual([
      { itemId: 'enemy-losses', reason: "the bot's user has no key of Tavily" }
    ])
    const empty = (): Promise<FixedItemSearch> => Promise.resolve({ search: () => Promise.resolve([]) })
    expect((await none().fill([aSearchFixedItem()], bot({ search: empty }))).failed[0]?.reason).toBe(
      'the search found nothing'
    )
  })

  it('uses an outcome recorded for the run as it is, also for an item not due any more, and sends nothing for it', async () => {
    const requests = new ScriptedRequests({ 'https://api.test/': rates })
    const records = new MemoryFixedItemRecords()
    const fill = new FillFixedItems(requests, headers({}), new FakeLanguageModel(), records, log)
    const onFriday = anApiFixedItem('https://api.test', { weekdays: ['fri'] })
    const first = await fill.fill(
      [onFriday],
      bot({ at: new Date('2026-12-12T03:30:00Z'), timeZone: 'America/New_York' })
    )
    expect(first.filled).toHaveLength(1)
    expect(requests.sent).toHaveLength(2)

    const retry = await fill.fill(
      [onFriday],
      bot({ at: new Date('2026-12-12T06:00:00Z'), timeZone: 'America/New_York' })
    )

    expect(requests.sent).toHaveLength(2)
    expect(retry).toEqual(first)
  })

  it('fills only the due items that have no record, keeping the order of the configuration', async () => {
    const requests = new ScriptedRequests({ 'https://api.test/': rates, 'https://other.test/': rates })
    const records = new MemoryFixedItemRecords()
    const fill = new FillFixedItems(requests, headers({}), new FakeLanguageModel(), records, log)
    const second = anApiFixedItem('https://other.test', { id: 'second' })
    await fill.fill([second], bot())
    requests.sent.length = 0

    const both = await fill.fill([anApiFixedItem('https://api.test', { id: 'first' }), second], bot())

    expect(both.filled.map((item) => item.id)).toEqual(['first', 'second'])
    expect(requests.sent.map((spec) => new URL(spec.url).origin)).toEqual(['https://api.test', 'https://api.test'])
  })

  it('keeps a failed item left out with its reason, and does not try it again', async () => {
    const requests = new ScriptedRequests({ 'https://api.test/': '<html>' })
    const fill = new FillFixedItems(requests, headers({}), new FakeLanguageModel(), new MemoryFixedItemRecords(), log)
    const item = anApiFixedItem('https://api.test')

    const first = await fill.fill([item], bot())
    const retry = await fill.fill([item], bot())

    expect(first.failed).toEqual([{ itemId: 'nbu-rates', reason: 'the answer of "usd" is not JSON' }])
    expect(retry).toEqual(first)
    expect(requests.sent).toHaveLength(2)
  })

  it('records the outcome of an item that was filled when another throws an unexpected error', async () => {
    const records = new MemoryFixedItemRecords()
    const requests = new ScriptedRequests({
      'https://api.test/': rates,
      'https://broken.test/': new Error('the store is down')
    })
    const fill = new FillFixedItems(requests, headers({}), new FakeLanguageModel(), records, log)

    await expect(
      fill.fill([anApiFixedItem('https://broken.test', { id: 'broken' }), anApiFixedItem('https://api.test')], bot())
    ).rejects.toThrow('the store is down')

    expect([...(await records.ofRun('run-1')).keys()]).toEqual(['nbu-rates'])
  })

  it('fails like a store failure when an outcome cannot be saved', async () => {
    const records = new MemoryFixedItemRecords()
    records.save = () => Promise.reject(new Error('the records are down'))
    const fill = new FillFixedItems(
      new ScriptedRequests({ 'https://api.test/': rates }),
      headers({}),
      new FakeLanguageModel(),
      records,
      log
    )

    await expect(fill.fill([anApiFixedItem('https://api.test')], bot())).rejects.toThrow('the records are down')
  })
})
