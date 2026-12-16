import { botConfigurationSchema, fixedItemTestSchema } from '@quaerentor/contracts'
import {
  type ItemDraft,
  itemDraftsOf,
  itemOf,
  itemProblemsOf,
  newField,
  newItem,
  newRequest,
  requestOf,
  secretNameOf,
  secretsOf,
  testOf,
  withItems
} from '../../src/lib/bots/items-draft'
import { richConfiguration } from './bot-fixture'

const topicId = richConfiguration.topics[0]?.id ?? ''

const field = (part: Partial<ReturnType<typeof newField>>): ReturnType<typeof newField> => ({ ...newField(), ...part })

const apiItem: ItemDraft = {
  ...newItem(topicId, 'api'),
  text: 'USD {USD} on {day} by {who}',
  subject: 'dollar\nrate',
  emoji: '$',
  weekdays: ['mon'],
  link: 'https://example.com/{date:yyyyMMdd}',
  label: 'Bank',
  requests: [
    {
      ...newRequest('main'),
      method: 'POST',
      url: ' https://api.example.com/rate ',
      query: 'code=USD\nflag',
      body: 'on={date:yyyyMMdd}',
      headers: 'accept-language: uk',
      secretHeaders: 'X-Key'
    }
  ],
  fields: [
    field({ name: 'USD', place: '$.rate', min: '1', max: '100', decimals: '2', decimalComma: true, highlight: true }),
    field({ name: 'day', type: 'date', source: 'selector', place: '.day', format: 'dd.MM', highlight: true }),
    field({ name: 'who', type: 'text', place: '$.who', maxLength: '20' })
  ]
}

const searchItem: ItemDraft = {
  ...newItem(topicId, 'search'),
  text: 'Oil {price}',
  subject: 'oil',
  query: 'oil price',
  description: 'the price of oil',
  fields: [field({ name: 'price', description: 'the price', type: 'date' })]
}

const saved = botConfigurationSchema.parse(withItems(richConfiguration, [apiItem, searchItem]))

describe('the drafts of the fixed items', () => {
  it('make items the contract takes, and read them back as they were', () => {
    expect(itemProblemsOf([apiItem, searchItem])).toEqual({})
    const [api, search] = itemDraftsOf(saved)

    expect(itemOf(api as ItemDraft)).toEqual(saved.topics[0]?.fixedItems[0])
    expect(itemOf(search as ItemDraft)).toEqual(saved.topics[0]?.fixedItems[1])
    expect(api?.requests[0]).toMatchObject({ headers: 'accept-language: uk', secretHeaders: 'X-Key' })
    expect(search).toMatchObject({ query: 'oil price', lookBackHours: '24' })
  })

  it('name the request of each value only when there are several', () => {
    const two = { ...apiItem, requests: [...apiItem.requests, { ...newRequest('other'), url: 'https://a.example/' }] }
    const named = { ...two, fields: two.fields.map((one) => ({ ...one, request: 'other' })) }

    expect(itemOf(named).fields).toEqual(expect.arrayContaining([expect.objectContaining({ request: 'other' })]))
    expect(requestOf(newRequest('get'))).toMatchObject({ method: 'GET', query: {} })
    expect(requestOf(newRequest('get'))).not.toHaveProperty('body')
  })

  it('show a problem at the control that holds what is wrong', () => {
    const wrong = {
      ...apiItem,
      requests: [{ ...newRequest('main'), url: 'http://example.com/', headers: 'cookie: a' }],
      fields: [field({ name: 'USD', place: 'rate' })]
    }

    expect(itemProblemsOf([wrong])).toMatchObject({
      [`${wrong.key}.requests.0.url`]: 'url',
      [`${wrong.key}.requests.0.headers`]: 'headers',
      [`${wrong.key}.fields.0.path`]: 'path'
    })
  })

  it('send the keys typed for the headers that a request still names', () => {
    const typed = {
      [secretNameOf(apiItem.key, 'main', 'X-Key')]: ' a-key ',
      [secretNameOf(apiItem.key, 'main', 'X-Gone')]: 'another'
    }

    expect(secretsOf(apiItem, typed)).toEqual([
      { itemId: apiItem.key, requestId: 'main', header: 'X-Key', value: 'a-key' }
    ])
    expect(secretsOf(apiItem, {})).toEqual([])
    const [kept] = itemDraftsOf(saved)
    const retyped = { [secretNameOf((kept as ItemDraft).key, 'main', 'X-Key')]: 'new' }
    expect(secretsOf(kept as ItemDraft, retyped)[0]?.itemId).toBe(apiItem.key)

    const test = fixedItemTestSchema.parse(testOf(apiItem, typed))
    expect(test.secrets).toEqual([{ requestId: 'main', header: 'X-Key', value: 'a-key' }])
    expect(testOf({ ...apiItem, fields: [newField()] }, {}).fields).toEqual([])
  })
})
