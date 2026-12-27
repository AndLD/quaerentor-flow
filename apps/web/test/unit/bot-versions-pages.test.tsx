import type { Account, BotVersionDetail, BotVersionPage } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import VersionPage from '../../src/app/[locale]/app/bots/[botId]/versions/[version]/page'
import VersionsPage from '../../src/app/[locale]/app/bots/[botId]/versions/page'
import { readBotVersion, readBotVersions } from '../../src/lib/bots/read-versions'
import { renderIn } from './render'

// The pages of a bot's versions and their reading of the API (I-204).

const BOT = '00000000-0000-4000-8000-0000000000b1'
const at = '2026-12-26T10:00:00.000Z'
const mockSession = jest.fn<Promise<Account | null>, []>()
const mockSetup = jest.fn()
const mockPost = jest.fn<Promise<unknown>, [string, unknown]>()
const mockGet = jest.fn<Promise<unknown>, [string, unknown]>()
const mockHistoryOpen = jest.fn<boolean, []>()

jest.mock('../../src/lib/bots/history-access', () => ({ historyOpenToUsers: () => mockHistoryOpen() }))
jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/bots/read-bots', () => ({ readBotSetup: () => mockSetup() as unknown }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () =>
    Promise.resolve({
      POST: (path: string, options: unknown) => mockPost(path, options),
      GET: (path: string, options: unknown) => mockGet(path, options)
    })
}))
jest.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) => {
    const { createTranslator } = jest.requireActual<typeof import('next-intl')>('next-intl')
    const { messages } = jest.requireActual<typeof import('../../src/i18n/messages')>('../../src/i18n/messages')
    return Promise.resolve(
      createTranslator({ locale: 'en', messages: messages.en, namespace: namespace as 'BotVersions' })
    )
  }
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/bots',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT FOUND')
  }
}))

const ann = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'en',
  timeZone: 'UTC',
  access: 'active',
  eraseAt: null
} as Account
const page: BotVersionPage = {
  next: 1,
  versions: [{ version: 2, at, maker: 'user', first: false, areas: ['limits'], unreadable: false }]
}
const detail: BotVersionDetail = {
  version: 2,
  at,
  maker: 'user',
  first: false,
  areas: ['limits'],
  unreadable: false,
  changes: [
    { area: 'limits', removed: [{ key: 'itemLimit', value: '30' }], added: [{ key: 'itemLimit', value: '12' }] }
  ],
  sites: { known: true, added: [], removed: [] },
  previous: 1
}
const params = (version = '2'): Promise<{ locale: string; botId: string; version: string }> =>
  Promise.resolve({ locale: 'en', botId: BOT, version })

beforeEach(() => {
  mockHistoryOpen.mockReturnValue(true)
  mockSession.mockResolvedValue(ann)
  mockSetup.mockResolvedValue({ id: BOT, name: 'News' })
  mockPost.mockResolvedValue({ data: page, response: { status: 200 } })
  mockGet.mockResolvedValue({ data: detail, response: { status: 200 } })
})

describe('the page of the versions of a bot', () => {
  it('lists them, and links the older ones by the cursor', async () => {
    renderIn('en', await VersionsPage({ params: params(), searchParams: Promise.resolve({}) }))

    expect(screen.getByRole('heading', { level: 1, name: 'Versions of the settings' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to News' })).toHaveAttribute('href', `/en/app/bots/${BOT}`)
    expect(screen.getByRole('link', { name: 'Version 2' })).toHaveAttribute('href', `/en/app/bots/${BOT}/versions/2`)
    expect(screen.getByRole('link', { name: 'Older versions' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT}/versions?after=1`
    )
    expect(mockPost).toHaveBeenCalledWith('/bots/{botId}/versions/search', expect.objectContaining({ body: {} }))
  })

  it('asks for the page after a cursor, and for the first page when the cursor is none that a version can be', async () => {
    await VersionsPage({ params: params(), searchParams: Promise.resolve({ after: '7' }) })
    await VersionsPage({ params: params(), searchParams: Promise.resolve({ after: '99999999999' }) })
    await VersionsPage({ params: params(), searchParams: Promise.resolve({ after: 'abc' }) })

    expect(mockPost.mock.calls.map(([, options]) => (options as { body: unknown }).body)).toEqual([
      { after: 7 },
      {},
      {}
    ])
  })

  it('is not there for a bot that is not the visitor’s', async () => {
    mockSetup.mockResolvedValue(null)
    await expect(VersionsPage({ params: params(), searchParams: Promise.resolve({}) })).rejects.toThrow('NOT FOUND')

    mockSetup.mockResolvedValue({ id: BOT, name: 'News' })
    mockPost.mockResolvedValue({ response: { status: 404 } })
    await expect(VersionsPage({ params: params(), searchParams: Promise.resolve({}) })).rejects.toThrow('NOT FOUND')
  })
})

describe('the page of one version of a bot', () => {
  it('opens it, with the way back to the list and to the version before it', async () => {
    renderIn('en', await VersionPage({ params: params() }))

    expect(screen.getByRole('heading', { level: 1, name: 'Version 2' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All the versions' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT}/versions`
    )
    expect(screen.getByTestId('version-change-limits')).toHaveTextContent('At most 12 items in a post')
    expect(mockGet).toHaveBeenCalledWith(
      '/bots/{botId}/versions/{version}',
      expect.objectContaining({ params: { path: { botId: BOT, version: '2' } } })
    )
  })

  it('links the run that found a site, and the version before it', async () => {
    const RUN = '00000000-0000-4000-8000-0000000000f1'
    mockGet.mockResolvedValue({
      data: {
        ...detail,
        maker: 'service',
        sites: {
          known: true,
          added: [{ kind: 'outlet', address: 'found.example', private: false, runId: RUN }],
          removed: []
        }
      },
      response: { status: 200 }
    })
    renderIn('en', await VersionPage({ params: params() }))

    expect(screen.getByRole('link', { name: 'The run that found it' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT}/runs/${RUN}`
    )
    expect(screen.getByRole('link', { name: 'The version before it: 1' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT}/versions/1`
    )
  })

  it.each(['0', 'abc', '2.5', '2147483648', '-1'])('is not there for the version %s', async (version) => {
    await expect(VersionPage({ params: params(version) })).rejects.toThrow('NOT FOUND')
  })

  it('is not there for a version or a bot that the visitor has not', async () => {
    mockGet.mockResolvedValue({ response: { status: 404 } })
    await expect(VersionPage({ params: params() })).rejects.toThrow('NOT FOUND')

    mockGet.mockResolvedValue({ data: detail, response: { status: 200 } })
    mockSetup.mockResolvedValue(null)
    await expect(VersionPage({ params: params() })).rejects.toThrow('NOT FOUND')
  })
})

describe('the pages of the versions while the history is closed to users (I-222)', () => {
  beforeEach(() => {
    mockHistoryOpen.mockReturnValue(false)
  })

  it('are not there, the list and a version, and read nothing of the bot', async () => {
    await expect(VersionsPage({ params: params(), searchParams: Promise.resolve({}) })).rejects.toThrow('NOT FOUND')
    await expect(VersionPage({ params: params() })).rejects.toThrow('NOT FOUND')

    expect(mockPost).not.toHaveBeenCalled()
    expect(mockGet).not.toHaveBeenCalled()
  })

  it('answer as before once it is open again', async () => {
    mockHistoryOpen.mockReturnValue(true)

    renderIn('en', await VersionsPage({ params: params(), searchParams: Promise.resolve({}) }))
    expect(screen.getByRole('heading', { level: 1, name: 'Versions of the settings' })).toBeInTheDocument()
  })

  it('are shut by the switch of the contracts as it stands', () => {
    const { historyOpenToUsers } = jest.requireActual<typeof import('../../src/lib/bots/history-access')>(
      '../../src/lib/bots/history-access'
    )

    expect(historyOpenToUsers()).toBe(false)
  })
})

describe('the reading of the versions', () => {
  it('names an answer of the API that is neither the data nor a 404, for the error page', async () => {
    mockPost.mockResolvedValue({ response: { status: 500 } })
    mockGet.mockResolvedValue({ response: { status: 500 } })

    await expect(readBotVersions(BOT)).rejects.toThrow('500')
    await expect(readBotVersion(BOT, 2)).rejects.toThrow('500')
  })
})
