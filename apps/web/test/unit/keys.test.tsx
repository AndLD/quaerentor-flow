import type { Account, ApiKeyStatus } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import KeysPage from '../../src/app/[locale]/app/keys/page'
import { KeyCard } from '../../src/components/keys/key-card'
import { readKeys } from '../../src/lib/keys/read-keys'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockGet = jest.fn()
const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: () => mockGet() as unknown })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/keys',
  useRouter: () => mockRouter,
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  }
}))

const KEY = `tvly-${'k'.repeat(32)}`
const SAVE = 'PUT /api/account/keys/tavily'
const DELETE = 'DELETE /api/account/keys/tavily'
const status = (state: ApiKeyStatus['state']): ApiKeyStatus => ({
  provider: 'tavily',
  hint: '…kkkk',
  state,
  updatedAt: '2026-12-16T10:00:00.000Z'
})
const card = (read: ApiKeyStatus | null): React.JSX.Element => (
  <KeyCard provider="tavily" name="Tavily" keysUrl="https://app.tavily.com" status={read} />
)
const type = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

describe("the page of the user's keys", () => {
  it.each([
    ['en', 'API keys', 'Key set, ending …kkkk', 'No key yet.'],
    ['uk', 'API-ключі', 'Ключ збережено, закінчується на …kkkk', 'Ключа ще немає.']
  ] as const)('shows what is kept of each provider in %s', async (locale, title, kept, none) => {
    mockSession.mockResolvedValue({ id: 'a', access: 'active', eraseAt: null } as Account)
    mockGet.mockResolvedValue({ data: { keys: [status('valid')] }, response: { status: 200 } })

    renderIn(locale, await KeysPage({ params: Promise.resolve({ locale }) }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
    expect(screen.getByText(kept)).toBeInTheDocument()
    expect(screen.getByText(none)).toBeInTheDocument()
    expect(await readKeys()).toEqual([status('valid')])
  })

  it('checks and saves a key, shows its state and clears the field', async () => {
    const asked = stubApi({ [SAVE]: () => json(status('quota_used_up')) })
    renderIn('en', card(null))

    type('Tavily key', ` ${KEY} `)
    press('Check and save the Tavily key')

    expect(await screen.findByRole('status')).toHaveTextContent('The key is saved.')
    expect(screen.getByText(/Its quota is used up/)).toBeInTheDocument()
    expect(asked[0]).toMatchObject({ body: { key: KEY } })
    expect(screen.getByLabelText('New Tavily key')).toHaveValue('')
  })

  it('sends nothing for a key that cannot be one, and tells what the provider refuses', async () => {
    const asked = stubApi({ [SAVE]: () => refusal('secret_refused') })
    renderIn('en', card(status('invalid')))

    expect(screen.getByText('The provider refuses this key. Replace it.')).toBeInTheDocument()
    type('New Tavily key', 'two words of a key')
    press('Check and save the Tavily key')
    expect(screen.getByLabelText('New Tavily key')).toHaveAccessibleDescription(
      'Copy the whole key: at least 16 characters and no space.'
    )
    expect(asked).toEqual([])
    type('New Tavily key', KEY)
    press('Check and save the Tavily key')

    expect(await screen.findByRole('alert')).toHaveTextContent('This token or key was refused.')
  })

  it('deletes a key only once confirmed', async () => {
    const asked = stubApi({ [DELETE]: () => json({ deleted: true }) })
    renderIn('en', card(status('valid')))

    press('Delete the Tavily key')
    press('Keep it')
    expect(asked).toEqual([])
    press('Delete the Tavily key')
    press('Yes, delete')

    await waitFor(() => {
      expect(screen.getByText('No key yet.')).toBeInTheDocument()
    })
  })
})
