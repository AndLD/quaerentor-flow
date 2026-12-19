import type { BotConfiguration } from '@quaerentor/contracts'
import { fixedItemsOf } from '../../../../../src/writing/application/fixed-items/fixed-items-of.js'
import { HtmlPageReader } from '../../../../../src/search/infrastructure/data-requests/html-page-reader.js'
import { ownerConfiguration } from '../../../../support/owner-configuration.js'

describe('the fixed items of a configuration', () => {
  it('gives each item with its topic, and a field of a one-request item the request it reads', () => {
    const [economy, second] = ownerConfiguration.topics
    const configuration: BotConfiguration = {
      ...ownerConfiguration,
      topics: [
        {
          ...(economy as BotConfiguration['topics'][number]),
          fixedItems: (economy?.fixedItems ?? []).map((item) =>
            item.kind === 'api'
              ? {
                  ...item,
                  requests: item.requests.slice(0, 1),
                  fields: item.fields.map((field) => ({ ...field, request: undefined }))
                }
              : item
          )
        },
        {
          ...(second as BotConfiguration['topics'][number]),
          fixedItems: [
            {
              kind: 'search',
              id: 'losses',
              position: 2,
              text: '{n}',
              subject: ['втрати'],
              query: 'втрати',
              description: 'the losses',
              sources: [],
              lookBackHours: 24,
              fields: [{ name: 'n', description: 'n', type: 'number', decimalComma: false }]
            }
          ]
        },
        ...ownerConfiguration.topics.slice(2)
      ]
    }
    const items = fixedItemsOf(configuration)
    expect(items.map((item) => [item.id, item.topicId, item.kind])).toEqual([
      ['nbu-rates', economy?.id, 'api'],
      ['losses', second?.id, 'search']
    ])
    const [api] = items
    expect(api?.kind === 'api' && api.fields.map((field) => field.request)).toEqual(['usd', 'usd'])
  })

  it('gives a field the empty request of an item that has none, which its filling then fails', () => {
    const [economy] = ownerConfiguration.topics
    const item = economy?.fixedItems[0]
    if (item?.kind !== 'api') throw new Error('the owner configuration has an API item first')
    const [only] = fixedItemsOf({
      ...ownerConfiguration,
      topics: [
        {
          ...economy,
          fixedItems: [
            { ...item, requests: [], fields: item.fields.map((field) => ({ ...field, request: undefined })) }
          ]
        }
      ] as BotConfiguration['topics']
    })
    expect(only?.kind === 'api' && only.fields.map((field) => field.request)).toEqual(['', ''])
  })

  it('reads nothing from a page whose match has no text', () => {
    expect(new HtmlPageReader().textAt('<b> </b>', 'b')).toBeUndefined()
  })
})
