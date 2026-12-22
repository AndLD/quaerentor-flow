import { addressOf, lineIdsOf, lineOfField, lineOfRequest, linesWithProblems } from '../../src/lib/bots/item-lines'
import { type ItemDraft, newItem } from '../../src/lib/bots/items-draft'

const base = newItem('energy', 'api')
const [field] = base.fields
const [request] = base.requests
if (field === undefined || request === undefined) throw new Error('A new item has a value and a request')
const [firstField, secondField] = [field, field]
const [firstRequest, secondRequest] = [request, request]
const item: ItemDraft = {
  ...base,
  key: 'quote',
  fields: [
    { ...firstField, key: 'f1' },
    { ...secondField, key: 'f2' }
  ],
  requests: [
    { ...firstRequest, id: 'r1' },
    { ...secondRequest, id: 'r2' }
  ]
}

describe('the lines of a fixed item', () => {
  it('are named by the id of the value or of the request, the values first', () => {
    expect(lineIdsOf(item)).toEqual(['field:f1', 'field:f2', 'request:r1', 'request:r2'])
    expect(lineOfField({ ...field, key: 'f2' })).toBe('field:f2')
    expect(lineOfRequest({ ...request, id: 'r1' })).toBe('request:r1')
  })

  it('hold the problems of their own parts, in the order the editor shows them', () => {
    const lines = linesWithProblems(item, {
      'quote.requests.1.url': 'https',
      'quote.fields.1.name': 'required',
      'quote.requests.0.headers': 'headers'
    } as never)

    expect([...lines]).toEqual(['field:f2', 'request:r1', 'request:r2'])
  })

  it('leave out the problems of the item itself, of all its values, of another item and of a line that is not there', () => {
    const lines = linesWithProblems(item, {
      'quote.link': 'https',
      'quote.fields': 'required',
      'other.fields.0.name': 'required',
      'quote.fields.7.name': 'required'
    } as never)

    expect(lines.size).toBe(0)
  })
})

describe("the address on a request's line", () => {
  it.each([
    [
      'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange',
      'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange'
    ],
    ['  https://api.example.com/rates?key=SECRET&json ', 'https://api.example.com/rates…'],
    ['https://api.example.com/rates#top', 'https://api.example.com/rates…'],
    ['https://user:pass@api.example.com/rates', 'https://api.example.com/rates'],
    ['', '']
  ])('is cut of what may hold a key: %s', (url, shown) => {
    expect(addressOf(url)).toBe(shown)
  })
})
