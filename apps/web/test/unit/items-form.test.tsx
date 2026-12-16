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

/** Fills a new item filled by a request, with a header that holds a key. */
function fillItem(): void {
  press('Add an item filled by a request')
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
    stubApi({ [SAVE]: () => json(richBot), [SECRET]: () => refusal(503, 'secret_store_unavailable') })
    renderIn('en', form())

    fillItem()
    press('Save')

    expect(await screen.findByRole('alert')).toBeVisible()
  })

  it('shows what is wrong, sends nothing, and stops at the limit of the plan', () => {
    const asked = stubApi({})
    renderIn('en', form(1))

    press('Add an item filled by a request')
    press('Save')

    expect(screen.getByText('Enter an HTTPS address.')).toBeInTheDocument()
    expect(screen.getByText('Your plan allows no more than 1 fixed item in a bot.')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Add an item filled by a request' })[0]).toBeDisabled()
    press('Remove item 1')
    expect(screen.queryByLabelText('Text of the line')).not.toBeInTheDocument()
    expect(asked).toHaveLength(0)
  })

  it('edits every part of an item of either kind', () => {
    stubApi({})
    renderIn('en', form())

    fillItem()
    type('Emoji (optional)', '$')
    type('Place in the topic', '2')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Monday' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Monday' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Highlight the value' }))
    type('Method', 'POST')
    type('Query, one name=value per line', 'a=1')
    type('Body, one name=value per line', 'b=2')
    type('Headers, one Name: value per line', 'accept: json')
    type('Lowest allowed', '1')
    type('Highest allowed', '9')
    type('Decimals shown', '2')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show a comma for the decimal point' }))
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
          ? refusal(429, 'data_request_test_limit')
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
    fillItem()
    press('Test the request', 1)

    expect(await screen.findByText('41')).toBeInTheDocument()
    expect(screen.getByText('The request was blocked (forbidden-address)')).toBeInTheDocument()
    expect(screen.getByText('Only the start of the answer is shown.')).toBeInTheDocument()
    expect(screen.getByText('Nothing was found here')).toBeInTheDocument()
    limited = true
    press('Test the request', 1)
    expect(await screen.findByText(/all the request tests/)).toBeInTheDocument()
  })
})
