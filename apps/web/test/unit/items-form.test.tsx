import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import type { JSX } from 'react'
import { ItemsForm } from '../../src/components/bots/items/items-form'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const SAVE = `PUT /api/bots/${BOT_ID}`
const SECRET = `PUT /api/bots/${BOT_ID}/request-secrets`
const TEST = `POST /api/bots/${BOT_ID}/fixed-item-tests`

const type = (label: string | RegExp, value: string, index = 0): void => {
  const fields = screen.getAllByLabelText(label)
  fireEvent.change(fields[index] as HTMLElement, { target: { value } })
}
const press = (name: string | RegExp, index = 0): void => {
  fireEvent.click(screen.getAllByRole('button', { name })[index] as HTMLElement)
}
const form = (itemLimit = 5): JSX.Element => <ItemsForm bot={richBot} itemLimit={itemLimit} savedSecrets={[]} />

const secret = { name: 'x/main/x-key', hint: '…1234', updatedAt: '2026-12-16T10:00:00.000Z' }

/** Adds an item filled by a request to the first topic and fills it, with a header that holds a key. */
function fillItem(): void {
  press('Add an item filled by a request')
  fillFirst()
}

/** Fills the first item on the page; the fixture's own item, filled by a search, stands after it. */
function fillFirst(): void {
  type('Text of the line', 'USD {USD}')
  type('What it is about, one per line', 'dollar')
  type('Link of the source', 'https://example.com/')
  type('Name of the source', 'Bank')
  type('Address', 'https://api.example.com/')
  type('Headers that hold a key, one name per line', 'X-Key')
  type('Key for X-Key', 'a-key-1234')
  type('Name of the value', 'USD')
  type('JSON path', '$.rate')
}

describe('the form of the fixed items', () => {
  it('saves a new item, then the key of its header', async () => {
    const asked = stubApi({
      [SAVE]: () => json({ ...richBot, version: 4 }),
      [SECRET]: () => json(secret)
    })
    renderIn('en', form())

    fillItem()
    press('Save')

    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })
    expect(asked[1]?.body).toMatchObject({ header: 'X-Key', value: 'a-key-1234', requestId: 'main' })
  })

  it('says why a key was not saved', async () => {
    stubApi({ [SAVE]: () => json(richBot), [SECRET]: () => refusal('provider_unavailable', 503) })
    renderIn('en', form())

    fillItem()
    press('Save')

    expect(await screen.findByRole('alert')).toBeVisible()
  })

  it('shows what is wrong, sends nothing, and stops at the limit of the plan', () => {
    const asked = stubApi({})
    renderIn('en', form(2))

    press('Add an item filled by a request')
    press('Save')

    expect(screen.getAllByText('Enter an HTTPS address.')).toHaveLength(2)
    expect(screen.getByText('Your plan allows no more than 2 fixed items in a bot.')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Add an item filled by a request' })[0]).toBeDisabled()
    press('Remove item 1')
    expect(screen.getAllByLabelText('Text of the line')).toHaveLength(1)
    expect(asked).toHaveLength(0)
  })

  it('edits every part of an item of either kind', () => {
    stubApi({})
    renderIn('en', form())

    fillItem()
    type('Emoji (optional)', '$')
    type('Place in the topic', '2')
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Monday' })[0] as HTMLElement)
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Monday' })[0] as HTMLElement)
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Highlight the value' })[0] as HTMLElement)
    type('Method', 'POST')
    type('Query, one name=value per line', 'a=1')
    type('Body, one name=value per line', 'b=2')
    type('Headers, one Name: value per line', 'accept: json')
    type('Lowest allowed', '1')
    type('Highest allowed', '9')
    type('Decimals shown', '2')
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Show a comma for the decimal point' })[0] as HTMLElement)
    type('Read it by', 'selector')
    type('Selector of a page', '.rate')
    type('Type', 'text')
    type('Longest allowed, characters', '5')
    type('Type', 'date')
    type('Date format', 'dd.MM')
    press('Add a request')
    type('From the answer of', 'main')
    press('Remove request 2')
    press('Add a value')
    press('Remove value 2')
    press('Add an item filled by a search')
    const item = within(screen.getByRole('group', { name: 'Item 2' }))
    fireEvent.change(item.getByLabelText('Search query'), { target: { value: 'oil' } })
    fireEvent.change(item.getByLabelText('What the value is'), { target: { value: 'the price' } })
    const [source] = item.getByRole('group', { name: 'Sources' }).querySelectorAll('button')
    fireEvent.click(source as HTMLElement)

    expect(item.getByLabelText('Search query')).toHaveValue('oil')
    expect(source).toBeChecked()
  })

  it('tests the requests and shows the answer and the values, or why there are none', async () => {
    let limited = false
    stubApi({
      [TEST]: () =>
        limited
          ? refusal('data_request_test_limit', 429)
          : json({
              answers: [
                { requestId: 'main', body: '{"rate": 41}', cut: true },
                { requestId: 'two', cut: false, problem: { code: 'refused', detail: 'forbidden-address' } }
              ],
              values: [
                { name: 'USD', value: '41' },
                { name: 'EUR', problem: { code: 'not_found' } }
              ]
            })
    })
    renderIn('en', form())

    press('Add an item filled by a request')
    press('Test the request')
    expect(await screen.findByRole('alert')).toHaveTextContent('Fill in the requests')
    fillFirst()
    press('Test the request')

    expect(await screen.findByText('41')).toBeInTheDocument()
    expect(screen.getByText('The request was blocked (forbidden-address)')).toBeInTheDocument()
    expect(screen.getByText('Only the start of the answer is shown.')).toBeInTheDocument()
    expect(screen.getByText('Nothing was found here')).toBeInTheDocument()
    limited = true
    press('Test the request')
    expect(await screen.findByText(/all the request tests/)).toBeInTheDocument()
  })

  it('shows a saved key by its hint, and edits a saved item of requests with its sources', async () => {
    const asked = stubApi({ [SAVE]: () => json(richBot), [SECRET]: () => json(secret) })
    const hint = { name: 'quote/main/x-key', hint: '…9999', updatedAt: secret.updatedAt }
    const bot = {
      ...richBot,
      configuration: {
        ...richBot.configuration,
        topics: richBot.configuration.topics.map((topic) =>
          topic.id === 'energy'
            ? {
                ...topic,
                fixedItems: [
                  {
                    kind: 'api' as const,
                    id: 'quote',
                    position: 1,
                    text: 'USD {USD}',
                    subject: ['dollar'],
                    link: 'https://example.com/',
                    label: 'Bank',
                    timeoutMs: 10000,
                    retries: 2,
                    requests: [
                      {
                        id: 'main',
                        method: 'GET' as const,
                        url: 'https://api.example.com/',
                        query: {},
                        headers: {},
                        secretHeaders: ['X-Key']
                      }
                    ],
                    fields: [{ name: 'USD', type: 'text' as const, selector: '.rate' }]
                  }
                ]
              }
            : topic
        )
      }
    }
    renderIn('en', <ItemsForm bot={bot} itemLimit={5} savedSecrets={[hint]} />)

    expect(screen.getByText(/Saved: …9999/)).toBeInTheDocument()
    expect(screen.getByLabelText('Selector of a page')).toHaveValue('.rate')
    type('Link of the source', 'https://example.com/day')
    type('Name of the source', 'National bank')
    type('Text of the line', 'Dollar {USD}')
    type('What it is about, one per line', 'the dollar')
    press('Add a value')
    type('Name of the value', 'EUR', 1)
    expect(screen.getAllByLabelText('Name of the value')[0]).toHaveValue('USD')
    press('Remove value 2')
    const monday = screen.getAllByRole('checkbox', { name: 'Monday' })[0] as HTMLElement
    fireEvent.click(monday)
    expect(monday).toBeChecked()
    fireEvent.click(monday)
    expect(monday).not.toBeChecked()
    const sources = screen.getByRole('group', { name: 'Sources' }).querySelectorAll('button')
    const source = sources[0] as HTMLElement
    fireEvent.click(source)
    fireEvent.click(source)
    type('Look back, hours', '48')
    for (let added = 0; added < 4; added += 1) press('Add a request')
    type('Address', 'https://api.example.com/two', 1)
    expect(screen.getAllByLabelText('Address')[0]).toHaveValue('https://api.example.com/')
    expect(screen.queryByRole('button', { name: 'Add a request' })).not.toBeInTheDocument()
    for (let number = 5; number > 1; number -= 1) press(`Remove request ${String(number)}`)
    press('Save')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
  })
})
