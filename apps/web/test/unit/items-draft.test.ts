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
  secretNamesOfItem,
  secretOriginsOfUses,
  secretUsesOfItems,
  unboundOrigins,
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
      url: ' https://api.example.com/rate/{secret:PATH_KEY} ',
      query: 'code=USD\nflag\ntoken={secret:API_KEY}',
      body: 'on={date:yyyyMMdd}\nkey={secret:BODY_KEY}',
      headers: 'accept-language: uk\nX-Key: {secret:API_KEY}'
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
    expect(api?.requests[0]).toMatchObject({ headers: 'accept-language: uk\nX-Key: {secret:API_KEY}' })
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

  it('name the secrets that the requests use, in each part, and the places they are used at', () => {
    expect(secretNamesOfItem(apiItem)).toEqual(['PATH_KEY', 'API_KEY', 'BODY_KEY'])
    const [first] = apiItem.requests
    // The body of a GET is not sent, so a secret there is not used
    expect(secretNamesOfItem({ ...apiItem, requests: [{ ...(first as object), method: 'GET' } as never] })).toEqual([
      'PATH_KEY',
      'API_KEY'
    ])
    expect(secretNamesOfItem(searchItem)).toEqual([])
    expect(secretUsesOfItems([{ id: topicId, name: 'Rates' }], [searchItem, apiItem])).toEqual([
      {
        name: 'PATH_KEY',
        topic: 'Rates',
        item: 2,
        request: 1,
        host: 'api.example.com',
        origin: 'https://api.example.com'
      },
      {
        name: 'API_KEY',
        topic: 'Rates',
        item: 2,
        request: 1,
        host: 'api.example.com',
        origin: 'https://api.example.com'
      },
      {
        name: 'BODY_KEY',
        topic: 'Rates',
        item: 2,
        request: 1,
        host: 'api.example.com',
        origin: 'https://api.example.com'
      }
    ])
  })

  it('list the origins that each secret is used at, once, and those that a saved value was not given for', () => {
    const use = (name: string, origin: string | null): ReturnType<typeof secretUsesOfItems>[number] => ({
      name,
      topic: 'Rates',
      item: 1,
      request: 1,
      host: origin ?? '?',
      origin
    })
    const uses = [
      use('KEY', 'https://a.example'),
      use('KEY', 'https://b.example:8443'),
      use('KEY', 'https://a.example'),
      use('LOST', null)
    ]

    expect(secretOriginsOfUses(uses)).toEqual({ KEY: ['https://a.example', 'https://b.example:8443'], LOST: [] })
    expect(unboundOrigins({ origins: ['https://a.example'] }, ['https://a.example', 'https://b.example:8443'])).toEqual(
      ['https://b.example:8443']
    )
    expect(unboundOrigins({ origins: ['https://a.example'] }, ['https://a.example'])).toEqual([])
    // A name with no value saved is told as missing, not as given for other addresses
    expect(unboundOrigins(undefined, ['https://a.example'])).toEqual([])
  })

  it('send the values typed for the secrets that a request uses, trimmed, and none that it does not use', () => {
    const typed = { API_KEY: ' a-key-1234 ', GONE: 'another', PATH_KEY: '  ' }

    const test = fixedItemTestSchema.parse(testOf(apiItem, typed))
    expect(test.secrets).toEqual([{ name: 'API_KEY', value: 'a-key-1234' }])
    expect(testOf(apiItem, {}).secrets).toEqual([])
    expect(testOf({ ...apiItem, fields: [newField()] }, {}).fields).toEqual([])
    // The settings never hold a value: only the names
    expect(JSON.stringify(withItems(richConfiguration, [apiItem]))).not.toContain('a-key-1234')
  })
})
