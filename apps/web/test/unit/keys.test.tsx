import type { Account, ApiKeyStatus } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import KeysPage from '../../src/app/[locale]/app/keys/page'
import BotKeysPage from '../../src/app/[locale]/app/bots/[botId]/keys/page'
import { BotKeyCard } from '../../src/components/keys/bot-key-card'
import { KeyCard } from '../../src/components/keys/key-card'
import { readKeyList, readKeys, readOnServiceKeys } from '../../src/lib/keys/read-keys'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockGet = jest.fn<unknown, [string]>()
const mockAccess = jest.fn(() => 'owner')
const mockGifts = jest.fn(() => Promise.resolve([] as unknown[]))
const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('../../src/lib/bots/read-standing', () => ({
  ...jest.requireActual<object>('../../src/lib/bots/read-standing'),
  readStanding: () => Promise.resolve({ access: mockAccess(), ownerName: 'Owner', guests: 0, lastSaved: null }),
  readSharing: () => Promise.resolve({ shared: [], guestCounts: {} }),
  readMyInvitations: () => Promise.resolve([])
}))
jest.mock('../../src/lib/bots/read-gifts', () => ({ readBotGifts: () => mockGifts() }))
jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/keys',
  useRouter: () => mockRouter,
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT FOUND')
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
    mockGet.mockImplementation((path) =>
      Promise.resolve({
        data: path === '/account/keys/bots' ? { bots: [] } : { keys: [status('valid')] },
        response: { status: 200 }
      })
    )

    renderIn(locale, await KeysPage({ params: Promise.resolve({ locale }) }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
    expect(screen.getByText(kept)).toBeInTheDocument()
    expect(screen.getByText(none)).toBeInTheDocument()
    expect(await readKeys()).toEqual([status('valid')])
  })

  it('says which bots use a key of their own and not the account’s', async () => {
    mockSession.mockResolvedValue({ id: 'a', access: 'active', eraseAt: null } as Account)
    mockGet.mockImplementation((path) =>
      Promise.resolve({
        data:
          path === '/account/keys/bots'
            ? { bots: [{ botId: 'b1', name: 'Own keyed', providers: ['tavily'] }] }
            : { keys: [status('valid')] },
        response: { status: 200 }
      })
    )

    renderIn('en', await KeysPage({ params: Promise.resolve({ locale: 'en' }) }))

    expect(screen.getAllByText('These bots use a key of their own and not this one:')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Own keyed' })).toHaveAttribute('href', '/en/app/bots/b1/keys')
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

describe("a bot's own keys (I-188)", () => {
  const BOT = '00000000-0000-4000-8000-0000000000b1'
  const OWN_SAVE = `PUT /api/bots/${BOT}/keys/tavily`
  const OWN_DELETE = `DELETE /api/bots/${BOT}/keys/tavily`
  const own = (state: ApiKeyStatus['state'] = 'valid'): ApiKeyStatus => ({ ...status(state), hint: '…ownn' })
  const botCard = (ownKey: ApiKeyStatus | null, account: ApiKeyStatus | null): React.JSX.Element => (
    <BotKeyCard
      botId={BOT}
      provider="tavily"
      name="Tavily"
      keysUrl="https://app.tavily.com"
      own={ownKey}
      account={account}
    />
  )

  it('says which key a bot uses: its own, the account’s, or none', () => {
    const { unmount } = renderIn('en', botCard(own(), status('valid')))
    expect(screen.getByText('This bot uses its own key.')).toBeInTheDocument()
    expect(screen.getByText('Own key set, ending …ownn')).toBeInTheDocument()
    unmount()

    const second = renderIn('en', botCard(null, status('valid')))
    expect(screen.getByText('No key of its own: this bot uses the account’s key, ending …kkkk.')).toBeInTheDocument()
    second.unmount()

    renderIn('en', botCard(null, null))
    expect(screen.getByRole('status')).toHaveTextContent(
      'No key of its own, and none for the account. The bot’s sources of Tavily fail'
    )
  })

  it('is not found for a bot the visitor has not', async () => {
    mockSession.mockResolvedValue({ id: 'a', access: 'active', eraseAt: null } as Account)
    mockGet.mockImplementation(() => Promise.resolve({ data: undefined, response: { status: 404 } }))

    await expect(BotKeysPage({ params: Promise.resolve({ locale: 'en', botId: BOT }) })).rejects.toThrow('NOT FOUND')
  })

  it('shows a key the provider refuses in red, and one that was never checked as it is', () => {
    const { unmount } = renderIn('en', botCard(own('invalid'), null))
    expect(screen.getByText(/The provider refuses this key/)).toHaveClass('text-destructive')
    unmount()

    renderIn('en', botCard(own('unchecked'), null))
    expect(screen.getByText('Not checked yet.')).toHaveClass('text-muted-foreground')
  })

  it('says that a spent own key is not followed by the account’s', () => {
    renderIn('en', botCard(own('quota_used_up'), status('valid')))

    expect(screen.getByText(/the account’s key is not used instead/)).toBeInTheDocument()
  })

  it('checks and saves the bot’s own key at the bot’s route, and deletes it only once confirmed', async () => {
    const asked = stubApi({ [OWN_SAVE]: () => json(own()), [OWN_DELETE]: () => json({ deleted: true }) })
    renderIn('en', botCard(null, status('valid')))

    type('Tavily key', KEY)
    press('Check and save the Tavily key')
    expect(await screen.findByText('Own key set, ending …ownn')).toBeInTheDocument()
    expect(asked[0]).toMatchObject({ method: 'PUT', body: { key: KEY } })
    press('Delete the own Tavily key')
    press('Yes, delete')

    await waitFor(() => {
      expect(screen.getByText(/No key of its own: this bot uses the account’s key/)).toBeInTheDocument()
    })
    expect(asked.map(({ method }) => method)).toEqual(['PUT', 'DELETE'])
  })

  it.each([
    [
      'en',
      'Which keys to use',
      'The keys need not come from one account: each bot can have a key from any account or project of yours. Every provider has its own limits and terms.'
    ],
    [
      'uk',
      'Які ключі використовувати',
      "Ключі не обов'язково мають бути з одного облікового запису: кожен бот може мати ключ із будь-якого вашого облікового запису чи проєкту. У кожного провайдера свої ліміти й умови."
    ],
    [
      'ru',
      'Какие ключи использовать',
      'Ключи не обязательно должны быть из одного аккаунта: у каждого бота может быть ключ из любого вашего аккаунта или проекта. У каждого провайдера свои лимиты и условия.'
    ]
  ] as const)(
    'shows the advice and the note on where a key may come from in %s, with the links to the terms',
    async (locale, title, owners) => {
      mockSession.mockResolvedValue({ id: 'a', access: 'active', eraseAt: null } as Account)
      mockGet.mockImplementation((path) =>
        Promise.resolve({
          data: path.endsWith('/keys') ? { keys: [own()] } : { id: BOT, name: 'News', configuration: {} },
          response: { status: 200 }
        })
      )

      renderIn(locale, await BotKeysPage({ params: Promise.resolve({ locale, botId: BOT }) }))

      expect(screen.getByText(title)).toBeInTheDocument()
      expect(screen.getByText(new RegExp(owners.slice(0, 40)))).toBeInTheDocument()
      expect(document.querySelector('a[href="https://ai.google.dev/gemini-api/terms"]')).not.toBeNull()
      expect(document.querySelector('a[href="https://www.tavily.com/terms"]')).not.toBeNull()
      // The page never hints at a way around a limit
      expect(document.body.textContent).not.toMatch(/free|more quota|several accounts|безкошт|бесплатн/i)
    }
  )
})

describe('the pages of the keys of a user on the service’s keys (task 13.21)', () => {
  it.each([
    ['en', 'Your bots work on the service’s keys', 'You need no key of your own'],
    ['uk', 'Ваші боти працюють на ключах сервісу', 'Власний ключ вам не потрібен'],
    ['ru', 'Ваши боты работают на ключах сервиса', 'Собственный ключ вам не нужен']
  ] as const)('tell it in %s, ask for no key and give no advice on getting one', async (locale, title, lead) => {
    mockSession.mockResolvedValue({ id: 'a', access: 'active', eraseAt: null } as Account)
    mockGet.mockImplementation((path) =>
      Promise.resolve({
        data: path === '/account/keys/bots' ? { bots: [] } : { keys: [], serviceKeys: true },
        response: { status: 200 }
      })
    )

    renderIn(locale, await KeysPage({ params: Promise.resolve({ locale }) }))

    expect(screen.getByText(title)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(lead))).toBeInTheDocument()
    expect(document.querySelector('a[href="https://www.tavily.com/terms"]')).toBeNull()
    expect(document.body.textContent).not.toMatch(/free|безкошт|бесплатн/i)
  })
})

describe('the pages of a bot’s keys and the reading of the switch (task 13.21)', () => {
  const BOT = '00000000-0000-4000-8000-0000000000b1'
  const own = (): ApiKeyStatus => ({ ...status('valid'), provider: 'tavily' })
  const answer = (serviceKeys: boolean) => (path: string) =>
    Promise.resolve({
      data: path.endsWith('/keys')
        ? { keys: [{ ...status('valid'), provider: 'gemini' }], serviceKeys }
        : { id: BOT, name: 'News', configuration: {} },
      response: { status: 200 }
    })

  it('reads whether the bots are on the service’s keys, with the keys', async () => {
    mockGet.mockImplementation(answer(true))

    expect(await readOnServiceKeys()).toBe(true)
    expect((await readKeyList()).keys).toHaveLength(1)
  })

  it('tells a user on the service’s keys so on a bot’s page and shows only the keys the bot has of its own', async () => {
    mockSession.mockResolvedValue({ id: 'a', access: 'active', eraseAt: null } as Account)
    mockGet.mockImplementation((path) =>
      path.startsWith('/bots/') && path.endsWith('/keys')
        ? Promise.resolve({ data: { keys: [own()], serviceKeys: true }, response: { status: 200 } })
        : answer(true)(path)
    )

    renderIn('en', await BotKeysPage({ params: Promise.resolve({ locale: 'en', botId: BOT }) }))

    expect(screen.getByText('Your bots work on the service’s keys')).toBeInTheDocument()
    expect(screen.getAllByText(/Tavily/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Which keys to use/)).not.toBeInTheDocument()
  })

  it('tells a manager that the bot uses the account’s key of its owner, with no hint of it, and lets them set the bot’s own', async () => {
    mockAccess.mockReturnValue('manager')
    mockGifts.mockResolvedValue([
      { kind: 'api_key', ref: 'tavily', by: 'e***@e***.com', at: '2026-12-27T10:00:00.000Z' }
    ])
    mockSession.mockResolvedValue({ id: 'm', access: 'active', eraseAt: null } as Account)
    mockGet.mockImplementation((path) =>
      Promise.resolve({
        data: path.endsWith('/keys')
          ? { keys: [], serviceKeys: false, accountProviders: ['gemini'] }
          : path.endsWith('/gifts')
            ? { gifts: [{ kind: 'api_key', ref: 'tavily', by: 'e***@e***.com', at: '2026-12-27T10:00:00.000Z' }] }
            : { id: BOT, name: 'News', configuration: {} },
        response: { status: 200 }
      })
    )

    renderIn('en', await BotKeysPage({ params: Promise.resolve({ locale: 'en', botId: BOT }) }))
    mockAccess.mockReturnValue('owner')
    mockGifts.mockResolvedValue([])

    expect(screen.getByText('No key of its own: this bot uses the key of its owner’s account.')).toBeInTheDocument()
    expect(screen.getByTestId('manager-gives')).toBeInTheDocument()
    expect(screen.getAllByLabelText(/key/u).length).toBeGreaterThan(0)
    // The owner's account keys are not asked for by a manager: only the bot's list is read
    expect(mockGet).not.toHaveBeenCalledWith('/account/keys')
    expect(screen.getByTestId('gifts')).toHaveTextContent('Own key of the provider “tavily”')
    expect(screen.getByTestId('gifts')).toHaveTextContent('Given by e***@e***.com')
  })

  it('shows a user on the service’s keys the keys they saved, to delete, and no more', async () => {
    mockSession.mockResolvedValue({ id: 'a', access: 'active', eraseAt: null } as Account)
    mockGet.mockImplementation((path) =>
      Promise.resolve({
        data: path === '/account/keys/bots' ? { bots: [] } : { keys: [status('valid')], serviceKeys: true },
        response: { status: 200 }
      })
    )

    renderIn('en', await KeysPage({ params: Promise.resolve({ locale: 'en' }) }))

    expect(screen.getByText('Your bots work on the service’s keys')).toBeInTheDocument()
    expect(screen.getByText('Key set, ending …kkkk')).toBeInTheDocument()
    expect(screen.queryByLabelText('Google Gemini key')).not.toBeInTheDocument()
  })
})
